import { useEffect } from 'react'
import { animate, motion, useMotionValue, useTransform } from 'motion/react'

export default function CountUp({ value, decimals = 0, suffix = '' }: { value: number; decimals?: number; suffix?: string }) {
  const count = useMotionValue(0)
  const formatted = useTransform(count, current => `${current.toFixed(decimals)}${suffix}`)
  useEffect(() => {
    const animation = animate(count, value, { duration: 1.15, ease: 'easeOut' })
    return animation.stop
  }, [count, value])
  return <motion.span>{formatted}</motion.span>
}
