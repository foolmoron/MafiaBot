import { Button as KobalteButton } from '@kobalte/core/button';
import { splitProps, type ComponentProps, type JSX } from 'solid-js';

export type ButtonVariant = 'default' | 'primary' | 'danger';

export interface ButtonProps extends ComponentProps<typeof KobalteButton> {
  readonly variant?: ButtonVariant;
}

export function Button(props: ButtonProps): JSX.Element {
  const [local, rest] = splitProps(props, ['variant', 'class']);
  const variantClass = () => {
    switch (local.variant) {
      case 'primary':
        return 'xp-btn xp-btn-primary';
      case 'danger':
        return 'xp-btn xp-btn-danger';
      case 'default':
      case undefined:
        return 'xp-btn';
    }
  };

  return <KobalteButton class={`${variantClass()} ${local.class ?? ''}`} {...rest} />;
}
