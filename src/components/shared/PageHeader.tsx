import type { ReactNode } from "react";
import { motion, useReducedMotion } from "framer-motion";

type PageHeaderProps = { title: string; description: string; eyebrow?: string; action?: ReactNode };

export function PageHeader({ title, description, eyebrow = "WORKSPACE", action }: PageHeaderProps) {
  const reduceMotion = useReducedMotion();
  return <motion.header animate={{ opacity: 1, y: 0 }} initial={reduceMotion ? false : { opacity: 0, y: 8 }} transition={{ duration: 0.25 }} className="mb-7">
    <div className="flex items-end justify-between gap-4 max-[520px]:items-start">
      <div><div className="font-mono text-xs tracking-[0.12em] text-[#71816d]">{eyebrow}</div><h1 className="mb-2 mt-2 text-3xl font-medium tracking-[-0.04em] text-ink sm:text-4xl">{title}</h1><p className="m-0 max-w-3xl text-base leading-7 text-[#747a70]">{description}</p></div>
      {action && <div className="shrink-0 max-[520px]:self-end">{action}</div>}
    </div>
  </motion.header>;
}
