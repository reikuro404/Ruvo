package expo.modules.ruvonative

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.BitmapFactory
import android.widget.RemoteViews
import java.io.File

class RuvoWidgetProvider : AppWidgetProvider() {
  override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
    for (id in ids) manager.updateAppWidget(id, buildViews(context))
  }

  override fun onReceive(context: Context, intent: Intent) {
    super.onReceive(context, intent)
    val action = when (intent.action) {
      ACTION_PLAY_PAUSE -> "playPause"
      ACTION_NEXT -> "next"
      ACTION_PREV -> "previous"
      else -> null
    } ?: return
    val module = RuvoNativeModule.instance
    if (module != null && RuvoNativeModule.observing) {
      module.emitWidgetAction(action)
    } else {
      // App is not running: open it.
      context.packageManager.getLaunchIntentForPackage(context.packageName)?.let {
        it.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        context.startActivity(it)
      }
    }
  }

  companion object {
    const val ACTION_PLAY_PAUSE = "expo.modules.ruvonative.WIDGET_PLAY_PAUSE"
    const val ACTION_NEXT = "expo.modules.ruvonative.WIDGET_NEXT"
    const val ACTION_PREV = "expo.modules.ruvonative.WIDGET_PREV"
    private const val PREFS = "ruvo_widget"

    fun saveState(context: Context, title: String, artist: String, artPath: String?, playing: Boolean) {
      context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
        .putString("title", title)
        .putString("artist", artist)
        .putString("art", artPath)
        .putBoolean("playing", playing)
        .apply()
    }

    fun refreshAll(context: Context) {
      val manager = AppWidgetManager.getInstance(context)
      val ids = manager.getAppWidgetIds(ComponentName(context, RuvoWidgetProvider::class.java))
      if (ids.isEmpty()) return
      val views = buildViews(context)
      for (id in ids) manager.updateAppWidget(id, views)
    }

    private fun pending(context: Context, action: String, code: Int): PendingIntent {
      val i = Intent(context, RuvoWidgetProvider::class.java).setAction(action)
      return PendingIntent.getBroadcast(context, code, i, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    }

    fun buildViews(context: Context): RemoteViews {
      val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
      val views = RemoteViews(context.packageName, R.layout.ruvo_widget)
      views.setTextViewText(R.id.ruvo_widget_title, prefs.getString("title", null) ?: "Ruvo")
      views.setTextViewText(R.id.ruvo_widget_artist, prefs.getString("artist", null) ?: "Tap to open")
      val playing = prefs.getBoolean("playing", false)
      views.setImageViewResource(R.id.ruvo_widget_play, if (playing) R.drawable.ruvo_ic_pause else R.drawable.ruvo_ic_play)
      val art = prefs.getString("art", null)?.removePrefix("file://")
      var artSet = false
      if (art != null && File(art).exists()) {
        try {
          val opts = BitmapFactory.Options().apply { inSampleSize = 2 }
          val bmp = BitmapFactory.decodeFile(art, opts)
          if (bmp != null) {
            views.setImageViewBitmap(R.id.ruvo_widget_art, bmp)
            artSet = true
          }
        } catch (_: Exception) {}
      }
      if (!artSet) views.setImageViewResource(R.id.ruvo_widget_art, R.drawable.ruvo_widget_art_placeholder)
      views.setOnClickPendingIntent(R.id.ruvo_widget_play, pending(context, ACTION_PLAY_PAUSE, 1))
      views.setOnClickPendingIntent(R.id.ruvo_widget_next, pending(context, ACTION_NEXT, 2))
      views.setOnClickPendingIntent(R.id.ruvo_widget_prev, pending(context, ACTION_PREV, 3))
      context.packageManager.getLaunchIntentForPackage(context.packageName)?.let {
        val open = PendingIntent.getActivity(context, 4, it, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        views.setOnClickPendingIntent(R.id.ruvo_widget_root, open)
      }
      return views
    }
  }
}
