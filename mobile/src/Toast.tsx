import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CircleCheck, AlertCircle } from 'lucide-react-native';
import Animated, {
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

type Kind = 'success' | 'error';
type ToastPayload = { id: number; text: string; kind: Kind };

const ToastContext = createContext<(text: string, kind?: Kind) => void>(() => {});

export function useToast() {
  return useContext(ToastContext);
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<ToastPayload | null>(null);
  const insets = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const anim = useSharedValue(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clear = useCallback((id: number) => {
    setToast((current) => (current?.id === id ? null : current));
  }, []);

  const show = useCallback(
    (text: string, kind: Kind = 'success') => {
      if (timer.current) clearTimeout(timer.current);
      const id = Date.now();
      setToast({ id, text, kind });
      anim.set(0);
      anim.set(reduce ? 1 : withSpring(1, { damping: 16, stiffness: 240, mass: 0.8 }));
      timer.current = setTimeout(() => {
        if (reduce) {
          anim.set(0);
          setToast((current) => (current?.id === id ? null : current));
          return;
        }
        anim.set(
          withTiming(0, { duration: 180 }, (finished) => {
            if (finished) scheduleOnRN(clear, id);
          }),
        );
      }, 2800);
    },
    [anim, reduce, clear],
  );

  useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  const motion = useAnimatedStyle(() => ({
    opacity: Math.min(1, Math.max(0, anim.get())),
    transform: [
      { translateY: interpolate(anim.get(), [0, 1], [-22, 0]) },
      { scale: interpolate(anim.get(), [0, 1], [0.94, 1]) },
    ],
  }));

  return (
    <ToastContext.Provider value={show}>
      {children}
      {toast && (
        <Animated.View
          pointerEvents="none"
          accessibilityLiveRegion="polite"
          style={[
            {
              position: 'absolute',
              top: insets.top + 12,
              left: 16,
              right: 16,
              zIndex: 100,
              alignItems: 'center',
            },
            motion,
          ]}
        >
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 9,
              maxWidth: 400,
              paddingHorizontal: 16,
              paddingVertical: 12,
              borderRadius: 16,
              backgroundColor: toast.kind === 'error' ? '#8f251c' : '#064725',
              borderWidth: 1,
              borderColor: toast.kind === 'error' ? '#d46d64' : 'rgba(182, 240, 148, 0.35)',
              boxShadow: '0px 10px 26px rgba(5, 44, 24, 0.28)',
            }}
          >
            {toast.kind === 'error' ? (
              <AlertCircle size={18} color="#ffd5d0" />
            ) : (
              <CircleCheck size={18} color="#ccf5a5" />
            )}
            <Text
              numberOfLines={2}
              style={{
                fontFamily: 'FiraGOSemi',
                fontSize: 13.5,
                lineHeight: 19,
                color: '#ffffff',
                flexShrink: 1,
              }}
            >
              {toast.text}
            </Text>
          </View>
        </Animated.View>
      )}
    </ToastContext.Provider>
  );
}
