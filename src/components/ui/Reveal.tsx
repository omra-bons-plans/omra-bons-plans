import { ReactNode, useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils';

interface RevealProps {
  children: ReactNode;
  className?: string;
  delay?: number; // ms — pour un effet en cascade
  direction?: 'up' | 'left' | 'right' | 'none';
}

/**
 * Scroll Reveal : fait apparaître le contenu en fondu + glissement
 * quand il entre dans le viewport (IntersectionObserver).
 * - Respecte prefers-reduced-motion (affichage immédiat).
 * - Fallback visible si IntersectionObserver indisponible.
 */
const Reveal = ({ children, className, delay = 0, direction = 'up' }: RevealProps) => {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (
      typeof IntersectionObserver === 'undefined' ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            setVisible(true);
            observer.disconnect();
          }
        });
      },
      { threshold: 0.1, rootMargin: '0px 0px -30px 0px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const hiddenTransform = {
    up: 'translate-y-12 scale-95',
    left: '-translate-x-12 scale-95',
    right: 'translate-x-12 scale-95',
    none: 'scale-95',
  }[direction];

  return (
    <div
      ref={ref}
      className={cn(
        'transition-all duration-700 ease-out will-change-transform',
        visible ? 'opacity-100 translate-x-0 translate-y-0 scale-100' : cn('opacity-0', hiddenTransform),
        className
      )}
      style={delay ? { transitionDelay: `${delay}ms` } : undefined}
    >
      {children}
    </div>
  );
};

export default Reveal;
