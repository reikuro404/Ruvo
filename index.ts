import './src/polyfills';
import { registerRootComponent } from 'expo';
import TrackPlayer from 'react-native-track-player';
import App from './App';
import { PlaybackService } from './src/player/service';

registerRootComponent(App);
TrackPlayer.registerPlaybackService(() => PlaybackService);
