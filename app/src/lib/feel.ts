import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

// Small physical feedback. Does nothing where the device can't (most browsers).
export const tap = () => { if (Platform.OS !== 'web') Haptics.selectionAsync().catch(() => {}); };
export const success = () => { if (Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {}); };
