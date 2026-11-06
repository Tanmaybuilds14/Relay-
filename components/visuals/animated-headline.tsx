"use client";

import { useEffect, useRef } from "react";
import { animate, stagger } from "animejs";
import { useReducedMotion } from "motion/react";
import { cn } from "@/lib/utils";

export function AnimatedHeadline({
  words,
  className,
}: {
  words: { text: string; accent?: boolean }[];
  className?: string;
}) {
  const ref = useRef<HTMLHeadingElement>(null);
  const reduce = useReducedMotion();

  useEffect(() => {
    const element = ref.current;
    if (!element) {
      return;
    }
    const targets = element.querySelectorAll<HTMLElement>("[data-word]");
    if (reduce) {
      targets.forEach((target) => {
        target.style.opacity = "1";
        target.style.transform = "none";
        target.style.filter = "none";
      });
      return;
    }

    const animation = animate(targets, {
      opacity: [0, 1],
      translateY: [26, 0],
      filter: ["blur(10px)", "blur(0px)"],
      delay: stagger(52, { start: 120 }),
      duration: 900,
      ease: "outExpo",
    });

    return () => {
      animation.pause();
    };
  }, [reduce]);

  return (
    <h1 ref={ref} className={cn("text-balance", className)}>
      {words.map((word, index) => (
        <span
          // Static, ordered copy: index is a stable key here.
          key={`${word.text}-${index}`}
          data-word
          className={cn(
            "mr-[0.24em] inline-block will-change-transform",
            word.accent &&
              "font-serif italic text-gradient-warm [text-shadow:0_0_46px_rgba(231,138,83,0.22)]",
          )}
          style={{ opacity: 0 }}
        >
          {word.text}
        </span>
      ))}
    </h1>
  );
}
