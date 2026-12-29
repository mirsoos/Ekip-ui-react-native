import React, { useState, useEffect, useCallback, type ComponentProps } from 'react';
import { View, StyleSheet, Platform, Keyboard } from 'react-native';
import { Tabs, useIsFocused } from 'expo-router';
import { BottomNav, type TabKey } from '@/src/components/navigation/BottomNav';
import { ActiveBottomNavTransition } from '@/src/components/common/ActiveBottomNavTransition';
import { AuroraBackground } from '@/src/components/AuroraBackground';
import { useTheme } from '@/src/lib/theme';

type DockProps = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0];

function TabDock({ state, navigateToTab }: DockProps) {
  const isFocused = useIsFocused();
  const [isKeyboardVisible, setKeyboardVisible] = useState(false);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const showSub = Keyboard.addListener(showEvent, () => setKeyboardVisible(true));
    const hideSub = Keyboard.addListener(hideEvent, () => setKeyboardVisible(false));
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  const active = state.routes[state.index].name as TabKey;
  const handleTabChange = useCallback((tab: TabKey) => {
    const target = state.routes.find((route) => route.name === tab);
    if (target && active !== tab) navigateToTab(target.key);
  }, [active, navigateToTab, state.routes]);

  return (
    <ActiveBottomNavTransition show={!isKeyboardVisible}>
      <BottomNav active={active} onChange={handleTabChange} paused={!isFocused} />
    </ActiveBottomNavTransition>
  );
}

const renderDock = (props: DockProps) => <TabDock {...props} />;

export default function TabsLayout() {
  const { isDark } = useTheme();
  return (
    <View style={styles.container}>
      <AuroraBackground isDark={isDark} />
      <Tabs
        tabBar={renderDock}
        screenOptions={{
          headerShown: false,
          sceneStyle: { backgroundColor: 'transparent' },
        }}
      >
        <Tabs.Screen name="discover" />
        <Tabs.Screen name="activity" />
        <Tabs.Screen name="create" />
        <Tabs.Screen name="chat" />
        <Tabs.Screen name="profile" />
      </Tabs>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
});
