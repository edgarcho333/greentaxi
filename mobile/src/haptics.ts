import { Platform } from 'react-native';
import * as Haptics from 'expo-haptics';

const native = Platform.OS === 'ios' || Platform.OS === 'android';

function run(task: () => Promise<void>) {
  if (!native) return;
  try {
    void task().catch(() => {});
  } catch {
    // Haptics are decoration; never let them break an interaction.
  }
}

export const hapticSelect = () => run(() => Haptics.selectionAsync());
export const hapticImpact = () => run(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light));
export const hapticSuccess = () =>
  run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success));
export const hapticWarning = () =>
  run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning));

export const SPRING_SNAPPY = { damping: 18, stiffness: 280, mass: 0.8 } as const;
export const SPRING_PILL = { damping: 20, stiffness: 240, mass: 0.85 } as const;
export const SPRING_POP = { damping: 14, stiffness: 260, mass: 0.7 } as const;
