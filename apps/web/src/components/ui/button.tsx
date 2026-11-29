import { Button as KobalteButton } from '@kobalte/core/button';
import { splitProps, type ComponentProps, type JSX } from 'solid-js';

export type ButtonVariant = 'default' | 'primary' | 'danger';

export interface ButtonProps extends ComponentProps<typeof KobalteButton> {
  readonly variant?: ButtonVariant;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  default: 'xp-btn',
  primary: 'xp-btn xp-btn-primary',
  danger: 'xp-btn xp-btn-danger',
};

export function Button(props: ButtonProps): JSX.Element {
  const [local, rest] = splitProps(props, ['variant', 'class']);
  const variantClass = () => VARIANT_CLASSES[local.variant ?? 'default'];

  return <KobalteButton class={`${variantClass()} ${local.class ?? ''}`} {...rest} />;
}
