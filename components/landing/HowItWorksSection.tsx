'use client'

import { Upload, Settings, Rocket } from 'lucide-react'
import { motion, useReducedMotion } from 'framer-motion'

const fadeUp = {
  hidden:  { opacity: 0, y: 20 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.5, ease: 'easeOut' } },
}

const stagger = {
  hidden:  {},
  visible: { transition: { staggerChildren: 0.08 } },
}

const STEPS = [
  {
    badge: '01',
    icon: Upload,
    title: 'Upload your contract',
    description:
      'Paste or drop a Python Intelligent Contract file. Shipyard parses constructor params automatically.',
  },
  {
    badge: '02',
    icon: Settings,
    title: 'Configure parameters',
    description:
      'Fill in constructor arguments with a typed form. No JSON wrangling, no CLI flags.',
  },
  {
    badge: '03',
    icon: Rocket,
    title: 'Deploy to any network',
    description:
      'Select a compatible environment, review the fee quote, and approve the transaction in your wallet.',
  },
]

const glassCard =
  'relative rounded-lg border border-white/[0.08] bg-[#101411] p-6 transition-colors duration-200 hover:border-white/[0.14]'

export default function HowItWorksSection() {
  const shouldReduce = useReducedMotion()
  const initial = shouldReduce ? 'visible' : 'hidden'

  return (
    <div>
      {/* Header */}
      <motion.div
        variants={stagger}
        initial={initial}
        whileInView="visible"
        viewport={{ once: true, margin: '-80px' }}
        className="mb-12 max-w-2xl"
      >
        <motion.span
          variants={fadeUp}
          className="font-mono text-[10px] uppercase tracking-[0.2em] text-emerald-400"
        >
          The Flow
        </motion.span>
        <motion.h2
          variants={fadeUp}
          className="mt-3 font-semibold tracking-[-0.03em] text-white"
          style={{ fontSize: 'clamp(24px, 3vw, 36px)' }}
        >
          Deploy in three steps.
        </motion.h2>
      </motion.div>

      {/* Cards + SVG connector */}
      <div className="relative">
        <svg
          className="pointer-events-none absolute left-0 right-0 top-12 hidden md:block"
          height="2"
          style={{ width: '100%' }}
          aria-hidden
        >
          <motion.line
            x1="17%"
            y1="1"
            x2="83%"
            y2="1"
            stroke="#34d399"
            strokeWidth="1"
            strokeDasharray="6 4"
            initial={{ opacity: 0 }}
            whileInView={{ opacity: shouldReduce ? 0 : 0.4 }}
            viewport={{ once: true }}
            transition={{ duration: 1.2, ease: 'easeInOut' }}
          />
        </svg>

        <motion.div
          variants={stagger}
          initial={initial}
          whileInView="visible"
          viewport={{ once: true, margin: '-80px' }}
          className="grid grid-cols-1 gap-6 md:grid-cols-3"
        >
          {STEPS.map((step) => {
            const Icon = step.icon
            return (
              <motion.div key={step.badge} variants={fadeUp} className={glassCard}>
                <div className="mb-3 flex items-center gap-3">
                  <span className="flex h-8 w-8 items-center justify-center rounded-md bg-emerald-400/10 font-mono text-sm font-semibold text-emerald-400">
                    {step.badge}
                  </span>
                  <Icon size={18} className="text-neutral-400" />
                </div>
                <h3 className="mb-2 text-base font-semibold text-white">{step.title}</h3>
                <p className="text-sm leading-6 text-neutral-400">{step.description}</p>
              </motion.div>
            )
          })}
        </motion.div>
      </div>
    </div>
  )
}
