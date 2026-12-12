import React from 'react';
import { cn } from '../../../utils/cn';

interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: 'default' | 'elevated';
  padding?: 'sm' | 'md' | 'lg';
}

const PADDING_CLASSES: Record<NonNullable<CardProps['padding']>, string> = {
  sm: 'p-4',
  md: 'p-6 sm:p-8',
  lg: 'p-6 sm:p-10',
};

const VARIANT_CLASSES: Record<NonNullable<CardProps['variant']>, string> = {
  default: 'bg-white border border-black/10',
  elevated: 'bg-white border border-black/10 shadow-[0_18px_40px_-24px_rgba(0,0,0,0.22)]',
};

/**
 * Componente Card
 * Contenedor visual claro con bordes suaves y elevación sutil.
 */
const Card = React.forwardRef<HTMLDivElement, CardProps>(
  ({ variant = 'elevated', padding = 'lg', className, children, ...props }, ref) => (
    <div
      ref={ref}
      className={cn('rounded-xl animate-rise', PADDING_CLASSES[padding], VARIANT_CLASSES[variant], className)}
      {...props}
    >
      {children}
    </div>
  ),
);

Card.displayName = 'Card';

export default Card;
