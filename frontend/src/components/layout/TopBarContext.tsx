import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

export interface TopBarConfig {
  title?: string;
  subtitle?: string;
  backTo?: string | number;
  rightAction?: ReactNode;
}

interface TopBarContextValue {
  config: TopBarConfig;
  setConfig: (config: TopBarConfig) => void;
}

const TopBarContext = createContext<TopBarContextValue>({
  config: {},
  setConfig: () => {},
});

export function TopBarProvider({ children }: { children: ReactNode }) {
  const [config, setConfig] = useState<TopBarConfig>({});
  return (
    <TopBarContext.Provider value={{ config, setConfig }}>
      {children}
    </TopBarContext.Provider>
  );
}

export function useTopBarState() {
  return useContext(TopBarContext).config;
}

/**
 * Allows any page to declare its compact top app bar title, back destination, and right action.
 */
export function useTopBar(config: TopBarConfig) {
  const { setConfig } = useContext(TopBarContext);
  useEffect(() => {
    setConfig(config);
    return () => setConfig({});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config.title, config.subtitle, config.backTo, config.rightAction, setConfig]);
}
