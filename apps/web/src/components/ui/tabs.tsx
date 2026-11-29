import { Tabs as KobalteTabs } from '@kobalte/core/tabs';
import { splitProps, type ComponentProps, type JSX } from 'solid-js';

export const Tabs = KobalteTabs;
export const TabsContent = KobalteTabs.Content;

export function TabsList(props: ComponentProps<typeof KobalteTabs.List>): JSX.Element {
  const [local, rest] = splitProps(props, ['class']);
  return (
    <KobalteTabs.List
      class={`flex items-end gap-1 border-b border-[#8c887a] px-2 pt-1.5 ${local.class ?? ''}`}
      {...rest}
    />
  );
}

export function TabsTrigger(props: ComponentProps<typeof KobalteTabs.Trigger>): JSX.Element {
  const [local, rest] = splitProps(props, ['class']);
  return <KobalteTabs.Trigger class={`xp-tab ${local.class ?? ''}`} {...rest} />;
}
