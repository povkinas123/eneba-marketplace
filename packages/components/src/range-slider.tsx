"use client";

import { Slider } from "@base-ui/react/slider";
import { cn } from "./cn";

export type SliderRange = [number, number];

export type RangeSliderProps = {
  min: number;
  max: number;
  value: SliderRange;
  onValueChange: (range: SliderRange) => void;
  onValueCommitted: (range: SliderRange) => void;
  formatValue: (value: number) => string;
  disabled?: boolean;
  minLabel: string;
  maxLabel: string;
  className?: string;
};

const thumbClass =
  "size-5 rounded-full border-2 border-primary-foreground bg-primary shadow-card focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus";

export function RangeSlider({
  min,
  max,
  value,
  onValueChange,
  onValueCommitted,
  formatValue,
  disabled,
  minLabel,
  maxLabel,
  className,
}: RangeSliderProps) {
  if (max <= min) {
    return (
      <div className={cn("text-caption text-muted", className)}>
        {formatValue(value[0])}
      </div>
    );
  }

  return (
    <Slider.Root
      className={cn("grid w-full min-w-0 gap-1", className)}
      min={min}
      max={max}
      value={value}
      disabled={disabled}
      thumbCollisionBehavior="none"
      onValueChange={(next) => {
        if (typeof next !== "number") {
          onValueChange(next);
        }
      }}
      onValueCommitted={(next) => {
        if (typeof next !== "number") {
          onValueCommitted(next);
        }
      }}
      data-base-ui-swipe-ignore
    >
      <div
        aria-hidden="true"
        className="flex justify-between gap-3 text-caption text-muted"
      >
        <span>{formatValue(value[0])}</span>
        <span>{formatValue(value[1])}</span>
      </div>
      <Slider.Control className="relative flex min-h-10 w-full touch-none cursor-pointer items-center data-disabled:cursor-not-allowed data-disabled:opacity-60">
        <Slider.Track className="h-1.5 w-full rounded-pill border border-control bg-surface-raised">
          <Slider.Indicator className="rounded-pill bg-primary" />
          <Slider.Thumb
            index={0}
            aria-label={minLabel}
            getAriaValueText={(_, value) => formatValue(value)}
            data-range-thumb="minimum"
            className={thumbClass}
          />
          <Slider.Thumb
            index={1}
            aria-label={maxLabel}
            getAriaValueText={(_, value) => formatValue(value)}
            data-range-thumb="maximum"
            className={thumbClass}
          />
        </Slider.Track>
      </Slider.Control>
    </Slider.Root>
  );
}
