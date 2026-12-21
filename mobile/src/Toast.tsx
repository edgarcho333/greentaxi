import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, Platform, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CircleCheck, AlertCircle } from 'lucide-react-native';
import { useReducedMotion } from 'react-native-reanimated';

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
  const [anim] = useState(() => new Animated.Value(0));
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const show = useCallback(
    (text: string, kind: Kind = 'success') => {
      if (timer.current) clearTimeout(timer.current);
      setToast({ id: Date.now(), text, kind });
      if (reduce) {
        anim.setValue(1);
      } else {
        anim.setValue(0);
        Animated.spring(anim, {
          toValue: 1,
          speed: 20,
          bounciness: 5,
          useNativeDriver: Platform.OS !== 'web',
        }).start();
      }
      timer.current = setTimeout(() => {
        if (reduce) {
          setToast(null);
          return;
        }
        Animated.timing(anim, {
          toValue: 0,
          duration: 180,
          useNativeDriver: Platform.OS !== 'web',
        }).start(() => setToast(null));
      }, 2800);
    },
    [anim, reduce],
  );

  useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  return (
    <ToastContext.Provider value={show}>
      {children}
      {toast && (
        <Animated.View
          pointerEvents="none"
          accessibilityLiveRegion="polite"
          style={{
            position: 'absolute',
            top: insets.top + 12,
            left: 16,
            right: 16,
            zIndex: 100,
            alignItems: 'center',
            opacity: anim,
            transform: [
              {
                translateY: anim.interpolate({
                  inputRange: [0, 1],
                  outputRange: [-22, 0],
                }),
              },
              {
                scale: anim.interpolate({
                  inputRange: [0, 1],
                  outputRange: [0.94, 1],
                }),
              },
            ],
          }}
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
