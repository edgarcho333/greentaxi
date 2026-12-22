import { useEffect, useState, type ReactNode } from 'react';
import {
  Linking,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  type TextProps,
  type PressableProps,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useReducedMotion } from 'react-native-reanimated';
import { ArrowIcon, PhoneIcon } from './Icons';
import { useLanguage } from './language';
import { office, officeLabel } from './api';
import { hapticImpact, hapticSelect } from './haptics';
import { useToast } from './Toast';

// Flagship Green Taxi mobile palette: botanical emerald + crisp alabaster surfaces
export const green = '#0a6334',
  pine = '#053b22',
  action = '#095c31',
  mint = '#ccf5a5',
  selected = '#e8f6e8',
  ink = '#12231a',
  gray = '#5a6e61',
  line = '#dde7dc',
  fog = '#ffffff';

const faces = {
  regular: 'FiraGO',
  semi: 'FiraGOSemi',
  bold: 'FiraGOBold',
  title: 'BPG',
  action: 'BPG',
} as const;

export function T({ style, weight = 'regular', ...p }: TextProps & { weight?: keyof typeof faces }) {
  const { lang } = useLanguage();
  const face = lang !== 'ka' && faces[weight] === 'BPG' ? 'InterBold' : faces[weight];
  return <Text {...p} style={[{ fontFamily: face, color: ink, fontSize: 15 }, style]} />;
}

/** Tactile press button respecting reduced motion and preserving all layout styles */
export function Tap({
  style,
  disabledOpacity = 0.5,
  haptic,
  onPress,
  ...props
}: PressableProps & { disabledOpacity?: number; haptic?: 'select' | 'impact' }) {
  const reduce = useReducedMotion();
  return (
    <Pressable
      accessibilityRole="button"
      unstable_pressDelay={45}
      {...props}
      onPress={
        haptic && onPress
          ? (e) => {
              if (haptic === 'select') hapticSelect();
              else hapticImpact();
              onPress(e);
            }
          : onPress
      }
      style={(p) => [
        typeof style === 'function' ? style(p) : style,
        {
          opacity: props.disabled ? disabledOpacity : p.pressed ? 0.84 : 1,
          transform: [{ scale: p.pressed && !props.disabled && !reduce ? 0.97 : 1 }],
        },
      ]}
    />
  );
}

export function Button({
  title,
  label,
  press,
  disabled = false,
  call = false,
}: {
  title: string;
  label?: string;
  press: () => void;
  disabled?: boolean;
  call?: boolean;
}) {
  return (
    <Tap
      accessibilityLabel={label ?? title}
      disabled={disabled}
      onPress={press}
      style={[
        s.row,
        {
          backgroundColor: action,
          minHeight: 54,
          borderRadius: 16,
          justifyContent: 'center',
          paddingHorizontal: 16,
          boxShadow: '0px 8px 18px -4px rgba(6, 72, 37, 0.28)',
        },
      ]}
    >
      {call && <PhoneIcon color="#ffffff" size={19} />}
      <T weight="title" style={{ fontSize: 16.5, color: 'white', flexShrink: 1, textAlign: 'center' }}>
        {title}
      </T>
      {!call && <ArrowIcon color="#ffffff" size={19} />}
    </Tap>
  );
}

/** Opens a phone number or web link, and says so when the device cannot (iPad, simulator, no dialer). */
export function useOpenLink() {
  const showToast = useToast();
  const { t } = useLanguage();
  return (url: string, shown = url.replace(/^tel:/, '')) =>
    void Linking.openURL(url).catch(() =>
      showToast(
        url.startsWith('tel:')
          ? t('ზარი ვერ დაიწყო. ნომერი ' + shown, 'Could not start the call. Number ' + shown, 'Не удалось позвонить. Номер ' + shown)
          : t('ბმული ვერ გაიხსნა.', 'Could not open the link.', 'Не удалось открыть ссылку.'),
        'error',
      ),
    );
}

export function PhoneButton() {
  const openLink = useOpenLink();
  return <Button title={officeLabel} call press={() => openLink(office, '+995 ' + officeLabel)} />;
}

export function Page({
  title,
  children,
  refreshing = false,
  onRefresh,
}: {
  title: string;
  children: ReactNode;
  refreshing?: boolean;
  onRefresh?: () => void;
}) {
  // Show the pull spinner only for a pull the user made. Background refreshes
  // must not drive RefreshControl, or iOS pushes the list down and back.
  const [pulling, setPulling] = useState(false);
  useEffect(() => {
    if (!pulling) return;
    if (!refreshing) {
      const done = setTimeout(() => setPulling(false), 250);
      return () => clearTimeout(done);
    }
  }, [pulling, refreshing]);
  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={{ flex: 1, backgroundColor: '#f3f6f2' }}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentInsetAdjustmentBehavior="never"
        contentContainerStyle={s.page}
        refreshControl={
          onRefresh ? (
            <RefreshControl
              refreshing={pulling}
              onRefresh={() => {
                setPulling(true);
                onRefresh();
              }}
              tintColor={green}
              colors={[green]}
            />
          ) : undefined
        }
      >
        <T accessibilityRole="header" weight="title" style={{ fontSize: 21, lineHeight: 29, color: pine }}>
          {title}
        </T>
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}

export const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  split: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  page: {
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: 28,
    gap: 14,
    width: '100%',
    maxWidth: 460,
    alignSelf: 'center',
  },
  card: {
    backgroundColor: fog,
    padding: 16,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: line,
    boxShadow: '0px 4px 14px -6px rgba(6, 58, 34, 0.08), 0px 1px 3px rgba(6, 58, 34, 0.03)',
    gap: 12,
  },
  title: { fontSize: 16, fontFamily: 'BPG', color: pine },
  text: { lineHeight: 22.5, color: gray },
  link: { fontFamily: 'FiraGOSemi', color: green, fontSize: 14 },
  error: { color: '#a53226', lineHeight: 21 },
});
