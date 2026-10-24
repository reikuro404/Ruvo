package expo.modules.ruvonative

import android.content.ContentUris
import android.content.ContentValues
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.media.MediaMetadataRetriever
import android.media.MediaScannerConnection
import android.media.audiofx.BassBoost
import android.media.audiofx.Equalizer
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import android.util.Size
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import com.yausername.youtubedl_android.YoutubeDL
import com.yausername.youtubedl_android.YoutubeDLRequest
import java.io.FileInputStream
import java.io.FileOutputStream

class RuvoNativeModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw IllegalStateException("No React context")

  private var equalizer: Equalizer? = null
  private var bassBoost: BassBoost? = null
  private var eqSession: Int = -1

  @Volatile private var ytdlpReady = false
  private val ytdlpLock = Any()
  private fun ensureYtdlp() {
    synchronized(ytdlpLock) {
      if (!ytdlpReady) {
        YoutubeDL.getInstance().init(context.applicationContext)
        ytdlpReady = true
      }
    }
  }
  private fun ytdlpError(e: Throwable): String {
    val msg = e.message ?: e.javaClass.simpleName
    val err = msg.lines().lastOrNull { it.contains("ERROR") } ?: msg.lines().lastOrNull { it.isNotBlank() } ?: msg
    return err.replace(Regex("^ERROR:\\s*"), "").take(200)
  }

  override fun definition() = ModuleDefinition {
    Name("RuvoNative")
    Events("onWidgetAction")

    OnCreate { instance = this@RuvoNativeModule }
    OnDestroy {
      if (instance === this@RuvoNativeModule) instance = null
      releaseEq()
    }
    OnStartObserving { observing = true }
    OnStopObserving { observing = false }

    // ---------- Library scan (MediaStore) ----------
    AsyncFunction("scanAudio") { minDurationMs: Int ->
      val out = ArrayList<Map<String, Any?>>()
      val collection = MediaStore.Audio.Media.EXTERNAL_CONTENT_URI
      val cols = mutableListOf(
        MediaStore.Audio.Media._ID,
        MediaStore.Audio.Media.TITLE,
        MediaStore.Audio.Media.ARTIST,
        MediaStore.Audio.Media.ALBUM,
        MediaStore.Audio.Media.ALBUM_ID,
        MediaStore.Audio.Media.DURATION,
        MediaStore.Audio.Media.DATA,
        MediaStore.Audio.Media.DATE_ADDED,
        MediaStore.Audio.Media.MIME_TYPE,
        MediaStore.Audio.Media.SIZE,
        MediaStore.Audio.Media.TRACK
      )
      if (Build.VERSION.SDK_INT >= 29) cols.add(MediaStore.Audio.Media.RELATIVE_PATH)
      val selection = "${MediaStore.Audio.Media.IS_MUSIC} != 0 AND ${MediaStore.Audio.Media.DURATION} >= ?"
      context.contentResolver.query(collection, cols.toTypedArray(), selection, arrayOf(minDurationMs.toString()), null)?.use { c ->
        val iId = c.getColumnIndexOrThrow(MediaStore.Audio.Media._ID)
        val iTitle = c.getColumnIndex(MediaStore.Audio.Media.TITLE)
        val iArtist = c.getColumnIndex(MediaStore.Audio.Media.ARTIST)
        val iAlbum = c.getColumnIndex(MediaStore.Audio.Media.ALBUM)
        val iAlbumId = c.getColumnIndex(MediaStore.Audio.Media.ALBUM_ID)
        val iDur = c.getColumnIndex(MediaStore.Audio.Media.DURATION)
        val iData = c.getColumnIndex(MediaStore.Audio.Media.DATA)
        val iAdded = c.getColumnIndex(MediaStore.Audio.Media.DATE_ADDED)
        val iMime = c.getColumnIndex(MediaStore.Audio.Media.MIME_TYPE)
        val iSize = c.getColumnIndex(MediaStore.Audio.Media.SIZE)
        val iTrack = c.getColumnIndex(MediaStore.Audio.Media.TRACK)
        val iRel = if (Build.VERSION.SDK_INT >= 29) c.getColumnIndex(MediaStore.Audio.Media.RELATIVE_PATH) else -1
        while (c.moveToNext()) {
          val id = c.getLong(iId)
          val data = if (iData >= 0) c.getString(iData) else null
          val rel = if (iRel >= 0) c.getString(iRel) else null
          val folder = when {
            data != null -> File(data).parent ?: ""
            rel != null -> rel.trimEnd('/')
            else -> ""
          }
          out.add(
            mapOf(
              "mediaId" to id.toString(),
              "uri" to ContentUris.withAppendedId(collection, id).toString(),
              "title" to (if (iTitle >= 0) c.getString(iTitle) else null),
              "artist" to (if (iArtist >= 0) c.getString(iArtist) else null),
              "album" to (if (iAlbum >= 0) c.getString(iAlbum) else null),
              "albumId" to (if (iAlbumId >= 0) c.getLong(iAlbumId).toString() else null),
              "duration" to (if (iDur >= 0) c.getLong(iDur) / 1000.0 else 0.0),
              "path" to data,
              "folder" to folder,
              "dateAdded" to (if (iAdded >= 0) c.getLong(iAdded) else 0L),
              "mime" to (if (iMime >= 0) c.getString(iMime) else null),
              "size" to (if (iSize >= 0) c.getLong(iSize) else 0L),
              "trackNo" to (if (iTrack >= 0) c.getInt(iTrack) else 0)
            )
          )
        }
      }
      out
    }

    // ---------- Album art -> cached JPEG file ----------
    AsyncFunction("getArtwork") { uriStr: String, key: String, size: Int ->
      val dir = File(context.cacheDir, "ruvo-art").apply { mkdirs() }
      val safe = key.replace(Regex("[^A-Za-z0-9_.-]"), "_")
      val outFile = File(dir, "$safe.jpg")
      val none = File(dir, "$safe.none")
      if (outFile.exists()) return@AsyncFunction "file://" + outFile.absolutePath
      if (none.exists()) return@AsyncFunction null
      var bmp: Bitmap? = null
      try {
        val mmr = MediaMetadataRetriever()
        try {
          if (uriStr.startsWith("content://")) mmr.setDataSource(context, Uri.parse(uriStr))
          else mmr.setDataSource(uriStr.removePrefix("file://"))
          val bytes = mmr.embeddedPicture
          if (bytes != null) {
            val opts = BitmapFactory.Options().apply { inJustDecodeBounds = true }
            BitmapFactory.decodeByteArray(bytes, 0, bytes.size, opts)
            var sample = 1
            while (opts.outWidth / (sample * 2) >= size && opts.outHeight / (sample * 2) >= size) sample *= 2
            bmp = BitmapFactory.decodeByteArray(bytes, 0, bytes.size, BitmapFactory.Options().apply { inSampleSize = sample })
          }
        } finally {
          try { mmr.release() } catch (_: Exception) {}
        }
      } catch (_: Exception) {}
      if (bmp == null && Build.VERSION.SDK_INT >= 29 && uriStr.startsWith("content://")) {
        try { bmp = context.contentResolver.loadThumbnail(Uri.parse(uriStr), Size(size, size), null) } catch (_: Exception) {}
      }
      if (bmp == null) {
        try { none.createNewFile() } catch (_: Exception) {}
        return@AsyncFunction null
      }
      FileOutputStream(outFile).use { bmp!!.compress(Bitmap.CompressFormat.JPEG, 88, it) }
      "file://" + outFile.absolutePath
    }

    AsyncFunction("clearArtworkCache") {
      File(context.cacheDir, "ruvo-art").deleteRecursively()
      true
    }

    // ---------- Save a downloaded file into the public Music/Ruvo folder ----------
    AsyncFunction("saveToMusic") { srcPath: String, displayName: String, mimeType: String, title: String, artist: String, album: String, promise: Promise ->
      try {
        val src = File(srcPath.removePrefix("file://"))
        if (Build.VERSION.SDK_INT >= 29) {
          val resolver = context.contentResolver
          val collection = MediaStore.Audio.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
          val values = ContentValues().apply {
            put(MediaStore.Audio.Media.DISPLAY_NAME, displayName)
            put(MediaStore.Audio.Media.MIME_TYPE, mimeType)
            put(MediaStore.Audio.Media.RELATIVE_PATH, Environment.DIRECTORY_MUSIC + "/Ruvo")
            put(MediaStore.Audio.Media.TITLE, title)
            put(MediaStore.Audio.Media.IS_MUSIC, 1)
            put(MediaStore.Audio.Media.IS_PENDING, 1)
          }
          val uri = resolver.insert(collection, values) ?: throw IllegalStateException("MediaStore insert failed")
          resolver.openOutputStream(uri)?.use { os -> FileInputStream(src).use { it.copyTo(os) } }
            ?: throw IllegalStateException("Could not open output stream")
          val done = ContentValues().apply { put(MediaStore.Audio.Media.IS_PENDING, 0) }
          resolver.update(uri, done, null, null)
          src.delete()
          var path: String? = null
          resolver.query(uri, arrayOf(MediaStore.Audio.Media.DATA), null, null, null)?.use { c ->
            if (c.moveToFirst()) path = c.getString(0)
          }
          promise.resolve(mapOf("mediaId" to ContentUris.parseId(uri).toString(), "uri" to uri.toString(), "path" to path))
        } else {
          @Suppress("DEPRECATION")
          val dir = File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_MUSIC), "Ruvo").apply { mkdirs() }
          var dest = File(dir, displayName)
          var n = 1
          while (dest.exists()) { dest = File(dir, displayName.substringBeforeLast('.') + " ($n)." + displayName.substringAfterLast('.')); n++ }
          src.copyTo(dest)
          src.delete()
          MediaScannerConnection.scanFile(context, arrayOf(dest.absolutePath), arrayOf(mimeType)) { path, uri ->
            if (uri != null) promise.resolve(mapOf("mediaId" to ContentUris.parseId(uri).toString(), "uri" to uri.toString(), "path" to path))
            else promise.resolve(mapOf("mediaId" to null, "uri" to "file://" + dest.absolutePath, "path" to dest.absolutePath))
          }
        }
      } catch (e: Exception) {
        promise.reject("ERR_SAVE", e.message ?: "save failed", e)
      }
    }

    // ---------- yt-dlp on the phone (youtubedl-android: bundled Python + yt-dlp) ----------
    AsyncFunction("ytdlpVersion") { promise: Promise ->
      Thread {
        try {
          ensureYtdlp()
          promise.resolve(YoutubeDL.getInstance().version(context.applicationContext))
        } catch (e: Throwable) {
          promise.reject("ERR_YTDLP", ytdlpError(e), e)
        }
      }.start()
    }

    AsyncFunction("ytdlpUpdate") { promise: Promise ->
      Thread {
        try {
          ensureYtdlp()
          val st = YoutubeDL.getInstance().updateYoutubeDL(context.applicationContext, YoutubeDL.UpdateChannel._STABLE)
          promise.resolve(mapOf("status" to (st?.name ?: "UNKNOWN"), "version" to YoutubeDL.getInstance().version(context.applicationContext)))
        } catch (e: Throwable) {
          promise.reject("ERR_YTDLP_UPDATE", ytdlpError(e), e)
        }
      }.start()
    }

    AsyncFunction("ytdlpDownload") { videoId: String, outDir: String, promise: Promise ->
      Thread {
        try {
          ensureYtdlp()
          val dir = File(outDir.removePrefix("file://")).apply { mkdirs() }
          val prefix = "$videoId.ytdlp."
          dir.listFiles { f -> f.name.startsWith(prefix) }?.forEach { it.delete() }
          val req = YoutubeDLRequest("https://www.youtube.com/watch?v=$videoId")
          req.addOption("-f", "bestaudio[ext=m4a]/bestaudio[acodec^=mp4a]/bestaudio")
          req.addOption("-o", File(dir, "$prefix%(ext)s").absolutePath)
          req.addOption("--no-playlist")
          req.addOption("--no-part")
          req.addOption("--no-mtime")
          req.addOption("--fixup", "never")
          req.addOption("--retries", 3)
          req.addOption("--socket-timeout", 15)
          req.addOption("--concurrent-fragments", 4)
          req.addOption("--buffer-size", "16M")
          req.addOption("--extractor-args", "youtube:player_client=ios,android,web")
          val resp = YoutubeDL.getInstance().execute(req, "ruvo-$videoId")
          val out = dir.listFiles { f -> f.name.startsWith(prefix) }?.maxByOrNull { it.length() }
          if (out == null || out.length() < 20000) {
            throw IllegalStateException("no file. " + (resp.err.lines().lastOrNull { it.contains("ERROR") } ?: ""))
          }
          promise.resolve(mapOf("path" to out.absolutePath, "ext" to out.extension))
        } catch (e: Throwable) {
          promise.reject("ERR_YTDLP", ytdlpError(e), e)
        }
      }.start()
    }

    AsyncFunction("ytdlpCancel") { videoId: String ->
      try { YoutubeDL.getInstance().destroyProcessById("ruvo-$videoId") } catch (e: Throwable) { false }
    }

    AsyncFunction("mergeFiles") { partPaths: List<String>, destPath: String, promise: Promise ->
      Thread {
        try {
          val destFile = File(destPath.removePrefix("file://"))
          destFile.parentFile?.mkdirs()
          if (destFile.exists()) destFile.delete()
          FileOutputStream(destFile).use { outStream ->
            val outChannel = outStream.channel
            for (p in partPaths) {
              val partFile = File(p.removePrefix("file://"))
              if (partFile.exists()) {
                FileInputStream(partFile).use { inStream ->
                  val inChannel = inStream.channel
                  inChannel.transferTo(0, inChannel.size(), outChannel)
                }
                partFile.delete()
              }
            }
          }
          promise.resolve(true)
        } catch (e: Throwable) {
          promise.reject("ERR_MERGE", e.message ?: "Failed to merge files", e)
        }
      }.start()
    }

    // ---------- Equalizer + bass boost on the player's audio session ----------
    Function("getAudioSessionId") { currentSession() }

    AsyncFunction("eqInit") {
      val session = currentSession()
      ensureEq(session)
      val eq = equalizer ?: return@AsyncFunction mapOf("supported" to false, "sessionId" to session)
      val range = eq.bandLevelRange
      val bands = (0 until eq.numberOfBands).map { b ->
        mapOf("index" to b, "centerHz" to eq.getCenterFreq(b.toShort()) / 1000, "level" to eq.getBandLevel(b.toShort()).toInt())
      }
      val presets = (0 until eq.numberOfPresets).map { p -> eq.getPresetName(p.toShort()) }
      mapOf(
        "supported" to true,
        "sessionId" to session,
        "minLevel" to range[0].toInt(),
        "maxLevel" to range[1].toInt(),
        "bands" to bands,
        "presets" to presets,
        "bassSupported" to (bassBoost?.strengthSupported ?: false)
      )
    }

    AsyncFunction("eqApply") { enabled: Boolean, levels: List<Int>, bass: Int ->
      ensureEq(currentSession())
      val eq = equalizer ?: return@AsyncFunction false
      try {
        eq.enabled = enabled
        levels.forEachIndexed { i, l -> if (i < eq.numberOfBands) eq.setBandLevel(i.toShort(), l.toShort()) }
        bassBoost?.let {
          it.enabled = enabled && bass > 0
          if (it.strengthSupported) it.setStrength(bass.coerceIn(0, 1000).toShort())
        }
        true
      } catch (e: Exception) { false }
    }

    AsyncFunction("eqPresetLevels") { preset: Int ->
      ensureEq(currentSession())
      val eq = equalizer ?: return@AsyncFunction emptyList<Int>()
      eq.usePreset(preset.toShort())
      (0 until eq.numberOfBands).map { eq.getBandLevel(it.toShort()).toInt() }
    }

    // ---------- Home-screen widget ----------
    AsyncFunction("updateWidget") { title: String, artist: String, artPath: String?, playing: Boolean ->
      RuvoWidgetProvider.saveState(context, title, artist, artPath, playing)
      RuvoWidgetProvider.refreshAll(context)
      true
    }
  }

  private fun currentSession(): Int = System.getProperty("ruvo.audioSessionId")?.toIntOrNull() ?: 0

  private fun ensureEq(session: Int) {
    if (equalizer != null && eqSession == session) return
    releaseEq()
    try {
      equalizer = Equalizer(1000, session)
      eqSession = session
    } catch (e: Exception) {
      equalizer = null
    }
    try { bassBoost = BassBoost(1000, session) } catch (e: Exception) { bassBoost = null }
  }

  private fun releaseEq() {
    try { equalizer?.release() } catch (_: Exception) {}
    try { bassBoost?.release() } catch (_: Exception) {}
    equalizer = null
    bassBoost = null
    eqSession = -1
  }

  fun emitWidgetAction(action: String) {
    sendEvent("onWidgetAction", mapOf("action" to action))
  }

  companion object {
    @Volatile var instance: RuvoNativeModule? = null
    @Volatile var observing: Boolean = false
  }
}
