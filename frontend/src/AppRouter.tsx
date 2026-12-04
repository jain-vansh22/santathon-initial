import { Suspense, lazy } from 'react'
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import Site from './Site.tsx'
import './index.css'

const Landing = lazy(() => import('./Landing.tsx'))
const App = lazy(() => import('./App.tsx'))
const AboutPage = lazy(() => import('./pages.tsx').then(module => ({ default: module.AboutPage })))
const ScenesPage = lazy(() => import('./pages.tsx').then(module => ({ default: module.ScenesPage })))
const SceneDetailPage = lazy(() => import('./pages.tsx').then(module => ({ default: module.SceneDetailPage })))
const ExplorePage = lazy(() => import('./pages.tsx').then(module => ({ default: module.ExplorePage })))
const ContactPage = lazy(() => import('./pages.tsx').then(module => ({ default: module.ContactPage })))
const PricingPage = lazy(() => import('./pages.tsx').then(module => ({ default: module.PricingPage })))
const NotFoundPage = lazy(() => import('./pages.tsx').then(module => ({ default: module.NotFoundPage })))

export default function AppRouter() {
  return <BrowserRouter><Suspense fallback={<div className="route-loading" role="status">Opening FloodLens…</div>}><Routes>
    <Route element={<Site />}>
      <Route index element={<Landing />} />
      <Route path="app" element={<App />} />
      <Route path="about" element={<AboutPage />} />
      <Route path="scenes" element={<ScenesPage />} />
      <Route path="scenes/:sceneId" element={<SceneDetailPage />} />
      <Route path="explore" element={<ExplorePage />} />
      <Route path="contact" element={<ContactPage />} />
      <Route path="pricing" element={<PricingPage />} />
      <Route path="*" element={<NotFoundPage />} />
    </Route>
  </Routes></Suspense></BrowserRouter>
}
