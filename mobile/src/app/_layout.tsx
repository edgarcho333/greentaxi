import { embeddedAndroid } from '../artwork';
import { Tabs } from 'expo-router';
import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import { CarTaxiFront, Ticket, PhoneCall, type LucideIcon } from 'lucide-react-native';
import { View, Text } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { hasDeparted, OrdersProvider, useOrders } from '../orders';
import { LanguageProvider, useLanguage } from '../language';
import { ToastProvider } from '../Toast';
import { useSize } from '../Journey';
import { green, gray, line, selected } from '../ui';

function tab(title: string, Icon: LucideIcon, flex = 1, badge = 0) {
  return {
    title,
    tabBarAccessibilityLabel: title,
    tabBarItemStyle: { flex },
    tabBarIcon: function IconView({ focused }: { focused: boolean }) {
      const color = focused ? green : gray;
      return (
        <View style={{ alignItems: 'center', justifyContent: 'center' }}>
          {focused && (
            <View
              style={{
                height: 3,
                width: 34,
                backgroundColor: green,
                borderBottomLeftRadius: 4,
                borderBottomRightRadius: 4,
                position: 'absolute',
                top: -7,
              }}
            />
          )}
          <View
            style={{
              paddingHorizontal: 14,
              paddingVertical: 3,
              borderRadius: 12,
              backgroundColor: focused ? selected : 'transparent',
            }}
          >
            <Icon
              color={color}
              size={20}
              strokeWidth={focused ? 2.25 : 1.85}
              style={{ transform: [{ rotate: Icon === Ticket ? '-10deg' : '0deg' }] }}
            />
            {badge > 0 && (
              <View
                style={{
                  position: 'absolute',
                  top: -2,
                  right: 5,
                  minWidth: 16,
                  height: 16,
                  borderRadius: 9,
                  paddingHorizontal: 4,
                  backgroundColor: '#16873b',
                  borderWidth: 1.5,
                  borderColor: '#ffffff',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Text style={{ color: '#ffffff', fontFamily: 'InterBold', fontSize: 9.5, lineHeight: 11 }}>
                  {badge > 9 ? '9+' : badge}
                </Text>
              </View>
            )}
          </View>
        </View>
      );
    },
  };
}

export default function Layout() {
  const [loaded, error] = useFonts(
    embeddedAndroid
      ? {}
      : {
          BPG: require('../../assets/journey/BPGWeb002Caps.ttf'),
          InterBold: require('../../assets/journey/InterBold.ttf'),
          FiraGO: require('../../assets/FiraGO-400.ttf'),
          FiraGOSemi: require('../../assets/FiraGO-600.ttf'),
          FiraGOBold: require('../../assets/FiraGO-700.ttf'),
        },
  );
  if (!loaded && !error) return null;
  return (
    <LanguageProvider>
      <ToastProvider>
        <OrdersProvider>
          <Navigation />
        </OrdersProvider>
      </ToastProvider>
    </LanguageProvider>
  );
}

function Navigation() {
  const { lang, label } = useLanguage();
  const { orders } = useOrders();
  const { u, w } = useSize();
  const insets = useSafeAreaInsets();
  const activeCount = orders.filter(
    (o) => !!o.data && o.data.booking.status !== 'cancelled' && !hasDeparted(o.data),
  ).length;

  return (
    <>
      <StatusBar style="dark" />
      <Tabs
        screenOptions={{
          headerShown: false,
          tabBarHideOnKeyboard: true,
          tabBarActiveTintColor: green,
          tabBarInactiveTintColor: gray,
          tabBarLabelPosition: 'below-icon',
          tabBarStyle: {
            alignSelf: 'center',
            width: w,
            height: 64 + insets.bottom,
            paddingBottom: insets.bottom + 5,
            paddingTop: 3,
            paddingHorizontal: 6 * u,
            backgroundColor: '#ffffff',
            borderTopWidth: 1,
            borderTopColor: line,
            boxShadow: '0px -6px 18px rgba(6, 58, 34, 0.06)',
          },
          tabBarLabel: ({ children, color }) => (
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              maxFontSizeMultiplier={1.12}
              style={{
                fontFamily: lang === 'ka' ? 'BPG' : 'InterBold',
                fontSize: lang === 'ka' ? Math.max(10, 11.2 * u) : 11.5,
                color,
                textAlign: 'center',
                letterSpacing: -0.15,
              }}
            >
              {children}
            </Text>
          ),
          tabBarIconStyle: { height: 28, marginBottom: 1 },
        }}
      >
        <Tabs.Screen name="index" options={tab(label('home'), CarTaxiFront)} />
        <Tabs.Screen name="bookings" options={tab(label('trips'), Ticket, 1.42, activeCount)} />
        <Tabs.Screen name="help" options={tab(label('contacts'), PhoneCall)} />
        <Tabs.Screen name="alerts" options={{ href: null, title: label('alerts') }} />
        <Tabs.Screen name="booking" options={{ href: null, title: label('booking') }} />
      </Tabs>
    </>
  );
}
