import { useEffect, useId, useRef, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Image,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, {
  Easing,
  Extrapolation,
  FadeIn,
  FadeInDown,
  cancelAnimation,
  interpolate,
  useAnimatedReaction,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Defs, G, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { Check } from 'lucide-react-native';
import { languages, useLanguage, type Language } from './language';
import { green, line } from './ui';
import { artwork } from './artwork';
import { hapticImpact, hapticSelect, SPRING_PILL, SPRING_POP, SPRING_SNAPPY } from './haptics';
import { ArrowIcon } from './Icons';

export const paper = '#f3f6f2';
export const center: ViewStyle = { alignItems: 'center', justifyContent: 'center' };
export const row: ViewStyle = { flexDirection: 'row', alignItems: 'center' };
export const lift: ViewStyle = {
  backgroundColor: '#ffffff',
  boxShadow: '0px 6px 16px -6px rgba(6, 58, 34, 0.10), 0px 1px 4px rgba(6, 58, 34, 0.04)',
  borderColor: line,
  borderWidth: 1,
  borderRadius: 16,
};

export function useSize() {
  const { width, height } = useWindowDimensions();
  const { left, right, top } = useSafeAreaInsets();
  const w = Math.min(width - left - right, 440);
  const small = w <= 365;
  const short = height < 740;
  return { w, small, short, top, u: w / 426 };
}

// Refined botanical emerald gradients
const fills = {
  leaf: ['#1b8b42', '#0d6835', '#064825'],
  hour: ['#18823e', '#0b5e30', '#064423'],
  pale: ['#f3fbf0', '#e5f5e2'],
  road: ['#198443', '#0c6033', '#054424', '#032f19'],
};

export function Gradient({ tone, radius = 16 }: { tone: keyof typeof fills; radius?: number }) {
  const id = 'leaf' + useId().replace(/[^a-z0-9]/gi, '');
  const colors = fills[tone];
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: radius, overflow: 'hidden' }]}>
      <Svg width="100%" height="100%">
        <Defs>
          <LinearGradient id={id} x1="0%" y1="0%" x2="36%" y2="100%">
            {colors.map((color, i) => (
              <Stop key={color} offset={i / (colors.length - 1)} stopColor={color} />
            ))}
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#${id})`} />
      </Svg>
    </View>
  );
}

export function Flag({ code, width }: { code: Language; width: number }) {
  return (
    <View
      style={{
        width,
        height: (width * 2) / 3,
        borderRadius: Math.max(2.5, width * 0.14),
        overflow: 'hidden',
        backgroundColor: 'white',
        borderWidth: 0.5,
        borderColor: 'rgba(0,0,0,0.08)',
      }}
    >
      <Svg width="100%" height="100%" viewBox="0 0 60 40">
        {code === 'ka' ? (
          <G fill="#e30613">
            <Path d="M26 0h8v16h26v8H34v16h-8V24H0v-8h26Z" />
            {[
              [13, 8],
              [47, 8],
              [13, 32],
              [47, 32],
            ].map(([x, y]) => (
              <Path
                key={x + '-' + y}
                transform={`translate(${x} ${y}) scale(2)`}
                d="M-2.1-.8Q0-.4 2.1-.8V.8Q0 .4 -2.1.8ZM-.8-2.1Q-.4 0 -.8 2.1H.8Q.4 0 .8-2.1Z"
              />
            ))}
          </G>
        ) : code === 'en' ? (
          <G>
            <Rect width="60" height="40" fill="#063278" />
            <Path d="M0 0 60 40M60 0 0 40" stroke="white" strokeWidth="8" />
            <Path
              fill="#c8102e"
              d="M0 0 30 20H25.2L0 3.2ZM60 0 30 20V16.8L55.2 0ZM60 40 30 20H34.8L60 36.8ZM0 40 30 20V23.2L4.8 40Z"
            />
            <Path d="M30 0v40M0 20h60" stroke="white" strokeWidth="13" />
            <Path d="M30 0v40M0 20h60" stroke="#c8102e" strokeWidth="8" />
          </G>
        ) : (
          <G>
            <Rect width="60" height="14" y="13" fill="#1244ac" />
            <Rect width="60" height="14" y="26" fill="#da2926" />
          </G>
        )}
      </Svg>
    </View>
  );
}

/** Horizontal micro-shake driven by an incrementing key (0 -> -6 -> 6 -> -4 -> 4 -> 0 in 260ms) */
export function useShake(shakeKey: number) {
  const reduce = useReducedMotion();
  const x = useSharedValue(0);
  const seen = useRef(shakeKey);
  useEffect(() => {
    if (shakeKey === seen.current) return;
    seen.current = shakeKey;
    if (shakeKey <= 0 || reduce) return;
    x.set(
      withSequence(
        withTiming(-6, { duration: 52 }),
        withTiming(6, { duration: 52 }),
        withTiming(-4, { duration: 52 }),
        withTiming(4, { duration: 52 }),
        withTiming(0, { duration: 52 }),
      ),
    );
  }, [shakeKey, reduce, x]);
  return useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }] }));
}

const PAST_COVER = 240;

/** Sunlit illustrated hero banner with scroll-linked parallax and a slow ambient breath */
export function Cover({ scrollY }: { scrollY?: SharedValue<number> }) {
  const { u, short, small, top } = useSize();
  const { lang, change } = useLanguage();
  const reduce = useReducedMotion();
  const logo = (short ? 170 : small ? 174 : 182) * u;
  const scrimId = 'scrim' + useId().replace(/[^a-z0-9]/gi, '');
  const breath = useSharedValue(1);

  // Ambient breathing: paused when reduced motion is on or the cover has scrolled away.
  useAnimatedReaction(
    () => reduce || (scrollY ? scrollY.get() > PAST_COVER : false),
    (paused) => {
      if (paused) {
        cancelAnimation(breath);
      } else {
        breath.set(
          withRepeat(withTiming(1.02, { duration: 7000, easing: Easing.inOut(Easing.ease) }), -1, true),
        );
      }
    },
    [reduce],
  );

  const parallax = useAnimatedStyle(() => {
    const y = scrollY && !reduce ? scrollY.get() : 0;
    return {
      transform: [
        { translateY: interpolate(y, [-80, 0, 220], [-24, 0, 62], Extrapolation.CLAMP) },
        { scale: interpolate(y, [-80, 0], [1.1, 1], Extrapolation.CLAMP) * breath.get() },
      ],
    };
  });

  const itemW = (small ? 40 : 38) * u;
  const itemH = (small ? 34 : 32) * u;
  const step = itemW + 2 * u;
  const index = Math.max(0, languages.indexOf(lang));
  const slide = useSharedValue(index * step);
  useEffect(() => {
    const x = index * step;
    slide.set(reduce ? x : withSpring(x, SPRING_PILL));
  }, [index, step, reduce, slide]);
  const capsule = useAnimatedStyle(() => ({ transform: [{ translateX: slide.get() }] }));

  return (
    <View style={{ height: (short ? 176 : 198) * u + top, backgroundColor: '#a7d5ee', overflow: 'hidden' }}>
      <Animated.View style={[StyleSheet.absoluteFill, parallax]}>
        <Image
          source={artwork.cover}
          resizeMode="cover"
          blurRadius={5}
          style={{ position: 'absolute', width: '100%', height: 244 * u, bottom: -32 * u }}
        />
        <Image
          source={artwork.cover}
          resizeMode="cover"
          style={{ position: 'absolute', width: '100%', height: 214 * u, bottom: -4 * u }}
        />
      </Animated.View>

      {/* Soft top-edge contrast scrim behind the logo and language pill */}
      <View
        pointerEvents="none"
        style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 72 * u + top }}
      >
        <Svg width="100%" height="100%">
          <Defs>
            <LinearGradient id={scrimId} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#ffffff" stopOpacity={0.22} />
              <Stop offset="1" stopColor="#ffffff" stopOpacity={0} />
            </LinearGradient>
          </Defs>
          <Rect width="100%" height="100%" fill={`url(#${scrimId})`} />
        </Svg>
      </View>

      <View
        style={{
          width: logo,
          height: (logo * 397) / 1578,
          overflow: 'hidden',
          mixBlendMode: 'multiply',
          top: (short ? 10 : 18) * u + top,
          left: 18 * u,
          position: 'absolute',
        }}
      >
        <Image
          source={artwork.logo}
          accessibilityLabel="Green Taxi"
          style={{ width: logo * 1.1242, height: logo * 0.5621, left: -logo * 0.0621, top: -logo * 0.1553 }}
        />
      </View>

      {/* Crisp solid white language selector pill */}
      <View
        style={[
          row,
          {
            position: 'absolute',
            right: 16 * u,
            top: (short ? 10 : 18) * u + top,
            backgroundColor: '#ffffff',
            borderWidth: 1,
            borderColor: '#e2eae1',
            borderRadius: 14 * u,
            padding: 3 * u,
            gap: 2 * u,
            boxShadow: '0px 6px 16px rgba(5, 42, 24, 0.16)',
          },
        ]}
      >
        <Animated.View
          pointerEvents="none"
          style={[
            {
              position: 'absolute',
              left: 3 * u,
              top: 3 * u,
              width: itemW,
              height: itemH,
              borderRadius: 10 * u,
              backgroundColor: '#ffffff',
              borderWidth: 2,
              borderColor: green,
            },
            capsule,
          ]}
        />
        {languages.map((code, i) => {
          const active = lang === code;
          return (
            <Pressable
              key={code}
              accessibilityRole="button"
              accessibilityLabel={['ქართული', 'English', 'Русский'][i]}
              accessibilityState={{ selected: active }}
              onPress={() => {
                if (!active) hapticSelect();
                change(code);
              }}
              hitSlop={{ top: 5, bottom: 5 }}
              style={[center, { width: itemW, height: itemH, borderRadius: 10 * u }]}
            >
              <Flag code={code} width={(small ? 24 : 23) * u} />
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** Pulsing emerald-tinted skeleton strip while departure times load */
export function ShimmerSlots({ u }: { u: number }) {
  const pulse = useSharedValue(0.42);
  const reduce = useReducedMotion();

  useEffect(() => {
    if (reduce) {
      pulse.set(0.6);
      return;
    }
    pulse.set(
      withRepeat(withTiming(0.92, { duration: 680, easing: Easing.inOut(Easing.ease) }), -1, true),
    );
    return () => cancelAnimation(pulse);
  }, [pulse, reduce]);

  const motion = useAnimatedStyle(() => ({ opacity: pulse.get() }));

  return (
    <View style={[row, { gap: 8 * u, paddingVertical: 4, overflow: 'hidden' }]}>
      {Array.from({ length: 5 }).map((_, i) => (
        <Animated.View
          key={i}
          style={[
            {
              width: Math.max(74, 80 * u),
              height: Math.max(42, 44 * u),
              borderRadius: 14 * u,
              backgroundColor: '#e4eee3',
              borderWidth: 1,
              borderColor: '#d7e5d6',
            },
            motion,
          ]}
        />
      ))}
    </View>
  );
}

/** Staggered fade + gentle rise entrance for time-slot pills */
export function StaggerSlot({
  index,
  width,
  children,
}: {
  index: number;
  width?: number;
  children: ReactNode;
}) {
  const reduce = useReducedMotion();
  return (
    <Animated.View
      entering={reduce ? undefined : FadeInDown.delay(Math.min(index, 10) * 24).duration(210)}
      style={width ? { width } : { width: '23.48%' }}
    >
      {children}
    </Animated.View>
  );
}

export function Tick({ u, white = false, size = 19 }: { u: number; white?: boolean; size?: number }) {
  return (
    <View
      style={[
        center,
        {
          width: Math.max(17, size * u),
          height: Math.max(17, size * u),
          borderRadius: 20,
          backgroundColor: white ? '#ffffff' : green,
        },
      ]}
    >
      <Check color={white ? green : '#ffffff'} size={Math.max(11, size * 0.64 * u)} strokeWidth={2.8} />
    </View>
  );
}

function Confirmed({ id, reduce }: { id: number; reduce: boolean }) {
  const { lang, t } = useLanguage();
  const { u } = useSize();
  const pop = useSharedValue(reduce ? 1 : 0);
  useEffect(() => {
    if (!reduce) pop.set(withSpring(1, SPRING_POP));
  }, [pop, reduce]);
  const popStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, Math.max(0, pop.get())),
    transform: [{ scale: interpolate(pop.get(), [0, 1], [0.4, 1]) }],
  }));
  return (
    <Animated.View
      pointerEvents="none"
      accessibilityLiveRegion="polite"
      entering={reduce ? undefined : FadeIn.duration(160)}
      style={[StyleSheet.absoluteFill, center]}
    >
      <Gradient tone="leaf" radius={16} />
      <View style={[row, { gap: 9 * u }]}>
        <Animated.View style={popStyle}>
          <Tick u={u} white size={22} />
        </Animated.View>
        <Text
          numberOfLines={1}
          maxFontSizeMultiplier={1.1}
          style={{
            fontFamily: lang === 'ka' ? 'FiraGOBold' : 'InterBold',
            color: '#ffffff',
            fontSize: Math.max(15, 17 * u),
            fontVariant: ['tabular-nums'],
          }}
        >
          {t('მიღებულია', 'Received', 'Принято')} · №{id}
        </Text>
      </View>
    </Animated.View>
  );
}

/** Clean flagship emerald CTA button with tactile press detent, inline loading state, and confirmation morph */
export function BookButton({
  disabled,
  send,
  busy,
  title,
  confirmedId,
}: {
  disabled: boolean;
  send: () => void;
  busy: boolean;
  title?: string;
  confirmedId?: number | null;
}) {
  const { lang, label, t } = useLanguage();
  const { u } = useSize();
  const reduce = useReducedMotion();
  const confirmed = confirmedId != null;
  const press = useSharedValue(1);
  const arrowX = useSharedValue(0);

  useEffect(() => {
    if (!busy || reduce) {
      arrowX.set(0);
      return;
    }
    arrowX.set(withTiming(6, { duration: 220, easing: Easing.out(Easing.cubic) }));
  }, [busy, reduce, arrowX]);

  const motion = useAnimatedStyle(() => ({ transform: [{ scale: press.get() }] }));
  const arrowMotion = useAnimatedStyle(() => ({ transform: [{ translateX: arrowX.get() }] }));

  const dim = confirmed ? 1 : disabled ? (title ? 0.88 : 0.62) : 1;

  return (
    <Animated.View
      style={[
        {
          height: Math.max(54, 58 * u),
          borderRadius: 16,
          backgroundColor: '#074f29',
          boxShadow: '0px 8px 20px -4px rgba(5, 68, 36, 0.34)',
          overflow: 'hidden',
          opacity: dim,
        },
        motion,
      ]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={confirmed ? t('მიღებულია', 'Received', 'Принято') + ' №' + confirmedId : title || label('book')}
        disabled={disabled || confirmed}
        onPressIn={() => {
          if (!reduce) press.set(withSpring(0.975, SPRING_SNAPPY));
        }}
        onPressOut={() => press.set(withSpring(1, SPRING_SNAPPY))}
        onPress={() => {
          hapticImpact();
          send();
        }}
        style={[StyleSheet.absoluteFill, row, center, { paddingHorizontal: 18, gap: 10 }]}
      >
        <Gradient tone="leaf" radius={16} />
        {busy ? (
          <>
            <ActivityIndicator color="#ffffff" size="small" />
            <Text
              numberOfLines={1}
              maxFontSizeMultiplier={1.1}
              style={{
                fontFamily: lang === 'ka' ? 'FiraGOBold' : 'InterBold',
                color: '#ffffff',
                fontSize: Math.max(16, 17.5 * u),
                letterSpacing: 0.1,
              }}
            >
              {t('იგზავნება…', 'Sending…', 'Отправка…')}
            </Text>
          </>
        ) : (
          <>
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              maxFontSizeMultiplier={1.1}
              style={{
                fontFamily: lang === 'ka' ? 'FiraGOBold' : 'InterBold',
                color: '#ffffff',
                fontSize: Math.max(16.5, 18 * u),
                letterSpacing: 0.15,
              }}
            >
              {title || label('book')}
            </Text>
            {!title && (
              <Animated.View
                style={[
                  center,
                  {
                    position: 'absolute',
                    right: 12,
                    width: 34,
                    height: 34,
                    borderRadius: 11,
                    backgroundColor: '#ffffff',
                  },
                  arrowMotion,
                ]}
              >
                <ArrowIcon size={17} color={green} />
              </Animated.View>
            )}
          </>
        )}
        {confirmed && <Confirmed id={confirmedId} reduce={reduce} />}
      </Pressable>
    </Animated.View>
  );
}

// Layout-affecting keys belong on the inner pressable; everything else rides the outer scaling wrapper.
const inner = new Set([
  'flexDirection',
  'flexWrap',
  'alignItems',
  'justifyContent',
  'gap',
  'rowGap',
  'columnGap',
  'padding',
  'paddingHorizontal',
  'paddingVertical',
  'paddingLeft',
  'paddingRight',
  'paddingTop',
  'paddingBottom',
]);

export function Choice({
  active,
  children,
  accessibilityLabel,
  onPress,
  style,
  tone = 'leaf',
  disabled = false,
  radius = 14,
  haptic,
}: {
  active: boolean;
  children: ReactNode;
  accessibilityLabel: string;
  onPress: () => void;
  style: ViewStyle;
  tone?: 'leaf' | 'hour' | 'pale';
  disabled?: boolean;
  radius?: number;
  haptic?: 'select' | 'impact';
}) {
  const reduce = useReducedMotion();
  const press = useSharedValue(1);
  const motion = useAnimatedStyle(() => ({ transform: [{ scale: press.get() }] }));
  const outer: Record<string, unknown> = {};
  const layout: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(StyleSheet.flatten(style) ?? {})) {
    (inner.has(key) ? layout : outer)[key] = value;
  }
  const spring = { damping: 18, stiffness: 260, mass: 0.8 };
  return (
    <Animated.View
      style={[
        lift,
        {
          borderRadius: radius,
          borderColor: active ? (tone === 'pale' ? green : '#0a5e30') : line,
          borderWidth: active && tone === 'pale' ? 1.5 : 1,
          boxShadow:
            active && tone !== 'pale'
              ? '0px 6px 16px -4px rgba(7, 82, 42, 0.30)'
              : lift.boxShadow,
          opacity: disabled ? 0.5 : 1,
        },
        outer as ViewStyle,
        motion,
      ]}
    >
      {active && <Gradient tone={tone} radius={radius - 1} />}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        accessibilityState={{ selected: active, disabled }}
        {...(Platform.OS === 'web' ? { 'aria-pressed': active } : {})}
        disabled={disabled}
        onPressIn={() => {
          if (!reduce) press.set(withSpring(0.965, spring));
        }}
        onPressOut={() => press.set(withSpring(1, spring))}
        onPress={() => {
          if (haptic === 'select') hapticSelect();
          else if (haptic === 'impact') hapticImpact();
          onPress();
        }}
        style={[row, center, { flexGrow: 1, alignSelf: 'stretch', borderRadius: radius }, layout as ViewStyle]}
      >
        {children}
      </Pressable>
    </Animated.View>
  );
}
