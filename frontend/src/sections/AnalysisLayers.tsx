import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Layers3, ScanSearch, Sprout } from 'lucide-react'
import Folder from '../components/reactbits/Folder'
import ScrollReveal from '../components/reactbits/ScrollReveal'

const layers = [
  {
    icon: ScanSearch,
    number: '01',
    title: 'New water',
    file: 'new-water.layer',
    summary: 'Water mapped in the later image, compared with the earlier scene.',
    detail: 'This layer highlights water detected in the after image that was not detected in the before image.',
  },
  {
    icon: Sprout,
    number: '02',
    title: 'Land cover',
    file: 'land-cover.layer',
    summary: 'Land categories around the mapped water.',
    detail: 'Explore the land categories around the mapped water, including cropland, vegetation, and built-up areas.',
  },
  {
    icon: Layers3,
    number: '03',
    title: 'Image context',
    file: 'image-context.layer',
    summary: 'The source scenes and uncertainty overlay.',
    detail: 'Keep the source image pair in view and compare it with the analysis layers, including the uncertainty overlay.',
  },
]

const folderItems = layers.map(({ icon: Icon, number, title, file, summary }) => ({
  title: file,
  description: summary,
  content: <div className="fl-folder-file">
    <span className="fl-folder-file-meta">FLOODLENS LAYER · {number}</span>
    <Icon className="fl-folder-file-icon" size={23} strokeWidth={1.6} aria-hidden="true" />
    <strong>{title}</strong>
    <span className="fl-folder-file-copy">{summary}</span>
    <span className="fl-folder-file-type">MAP LAYER</span>
  </div>,
}))

export default function AnalysisLayers() {
  const [folderOpen, setFolderOpen] = useState(false)
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null)
  const [folderSize, setFolderSize] = useState(1.24)
  const selectedLayer = selectedIndex === null ? null : layers[selectedIndex]

  useEffect(() => {
    const query = window.matchMedia('(max-width: 560px)')
    const updateSize = () => setFolderSize(query.matches ? 0.82 : 1.24)
    updateSize()
    query.addEventListener('change', updateSize)
    return () => query.removeEventListener('change', updateSize)
  }, [])

  return <section className="fl-analysis" aria-labelledby="analysis-title">
    <div className="fl-analysis-content">
      <motion.div className="fl-analysis-heading" initial={{ opacity: 0, y: 16 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: '-60px' }} transition={{ duration: .6 }}>
        <p className="fl-eyebrow">INSIDE THE COMPARISON</p>
        <ScrollReveal
          id="analysis-title"
          containerClassName="fl-analysis-title"
          scrollContainerRef={null}
          mode="enter"
          splitBy="words"
          effect="rise"
          stagger={0.025}
          duration={0.62}
          baseOpacity={0.08}
          baseRotation={0}
          baseOffset={12}
          enableBlur
          blurStrength={2}
        >
          Open a layer to explore the scene.
        </ScrollReveal>
        <p>One folder keeps the three parts of the analysis together. Open it, then select a file.</p>
      </motion.div>

      <div className="fl-folder-area">
        <Folder
          className="fl-analysis-folder"
          label="SCENE LAYERS"
          items={folderItems}
          mode="flap"
          layout="row"
          variant="matte"
          color="#1786B4"
          paperColor="#E1F2FA"
          size={folderSize}
          openOn="click"
          open={folderOpen}
          onOpenChange={(nextOpen: boolean) => {
            setFolderOpen(nextOpen)
            if (!nextOpen) setSelectedIndex(null)
          }}
          onItemClick={(_: unknown, index: number) => setSelectedIndex(index)}
          draggable={false}
          zoomOnClick
          peek
          intro
          tilt={0.14}
          bounce={0.28}
          speed={0.86}
          closeOnOutsideClick
          theme="dark"
        />
        {!folderOpen && <span className="fl-folder-hint">Click to open</span>}
      </div>

      <AnimatePresence mode="wait">
        {selectedLayer && <motion.aside
          className="fl-folder-detail"
          key={selectedLayer.file}
          aria-live="polite"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: .24 }}
        >
          <span className="fl-folder-detail-meta">FILE OPEN · {selectedLayer.number}</span>
          <h3>{selectedLayer.title}</h3>
          <p>{selectedLayer.detail}</p>
        </motion.aside>}
      </AnimatePresence>

      <p className="fl-folder-status" aria-live="polite">
        {selectedLayer ? `${selectedLayer.title} selected` : folderOpen ? 'Choose one of the three files' : 'Three analysis layers · one folder'}
      </p>
    </div>
  </section>
}
