'use client';

import * as React from 'react';
import { cn } from '@/lib/utils';

function Input({ className, type, ...props }: React.ComponentProps<'input'>) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        'flex h-8 w-full min-w-0 rounded-lg border border-border bg-elevated px-2.5 py-1 text-[12.5px] text-foreground transition-[border-color,box-shadow] duration-150 ease-snappy outline-none',
        'placeholder:text-faint selection:bg-primary/25',
        'focus-visible:border-primary/50 focus-visible:ring-2 focus-visible:ring-ring/25',
        'disabled:cursor-not-allowed disabled:opacity-50',
        className,
      )}
      {...props}
    />
  );
}

export { Input };
