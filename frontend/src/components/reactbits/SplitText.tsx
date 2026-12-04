import { motion } from 'motion/react'

export default function SplitText({ text, as: Tag = 'span', className = '' }: { text: string; as?: 'span' | 'h2'; className?: string }) {
  return <Tag className={className} aria-label={text}><span aria-hidden="true">{text.split('').map((letter, index) => <motion.span className="split-letter" key={`${letter}-${index}`} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(index * .018, .38), duration: .25 }}>{letter === ' ' ? '\u00a0' : letter}</motion.span>)}</span></Tag>
}
