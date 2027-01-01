// =============================================================================
// Solar Design Studio — Main Page
// =============================================================================

import { useEffect, lazy, Suspense, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Wrench, SlidersHorizontal } from 'lucide-react';
import { useDesignStore } from '../../components/solar-studio/store/designStore';
import { useKeyboardShortcuts } from '../../components/solar-studio/hooks/useKeyboardShortcuts';
import TopBar from '../../components/solar-studio/toolbar/TopBar';
import LeftToolbar from '../../components/solar-studio/toolbar/LeftToolbar';
import DesignCanvas from '../../components/solar-studio/canvas/DesignCanvas';
import RightPanel from '../../components/solar-studio/panels/RightPanel';
import SLDView from '../../components/solar-studio/views/SLDView';
import LocationSelector from '../../components/solar-studio/LocationSelector';
import ProjectSetupWizard from '../../components/solar-studio/ProjectSetupWizard';
import TextFormatToolbar from '../../components/solar-studio/toolbar/TextFormatToolbar';
import '../../components/solar-studio/StudioStyles.css';

const ThreeJSView = lazy(() => import('../../components/solar-studio/views/ThreeJSView'));
const CADEditorView = lazy(() => import('../../components/solar-studio/views/CADEditorView'));

export default function StudioPage() {
  const { designId } = useParams<{ designId: string }>();
  const store = useDesignStore();
  const [showLocationSelector, setShowLocationSelector] = useState(false);

  // Keyboard shortcuts
  useKeyboardShortcuts();

  // Load design on mount
  useEffect(() => {
    if (designId) {
      store.loadDesign(designId).finally(() => {
        const state = useDesignStore.getState();
        if (!state.locationData && !state.projectOrigin && !state.latitude) {
          setShowLocationSelector(true);
        }
      });
    } else {
      const state = useDesignStore.getState();
      if (!state.locationData && !state.projectOrigin && !state.latitude) {
        store.setLocationData(null);
        setShowLocationSelector(true);
      }
    }
  }, [designId]);

  // Auto-save debounce
  useEffect(() => {
    if (!store.isDirty) return;
    const timer = setTimeout(() => {
      store.saveDesign();
    }, 3000);
    return () => clearTimeout(timer);
  }, [store.isDirty, store.roofs, store.obstructions, store.subArrays,
      store.inverters, store.dimensions, store.textBlocks]);

  const handleLocationSelect = (data: { address: string; lat: number; lng: number; elevation: number; imageUrl: string }) => {
    console.log('Location selected:', data);
    // Store the location data
    store.setLocationData(data);
    setShowLocationSelector(false);
  };

  return (
    <div className="studio-container">
      {!store.projectConfig && <ProjectSetupWizard />}
      
      {store.projectConfig && showLocationSelector && (
        <LocationSelector
          onClose={() => setShowLocationSelector(false)}
          onLocationSelect={handleLocationSelect}
        />
      )}
      
      {/* Developer Diagnostic Tooltip removed and moved to summary */}      
      <TopBar onOpenLocationSelector={() => setShowLocationSelector(true)} />
      <div className="studio-body" data-mobile-drawer={store.mobileDrawer ?? 'none'}>
        {/* Backdrop shown behind slide-in drawers on mobile */}
        <div
          className={`studio-mobile-backdrop ${store.mobileDrawer ? 'visible' : ''}`}
          onClick={() => store.setMobileDrawer(null)}
          aria-hidden={!store.mobileDrawer}
        />

        <LeftToolbar />
        <TextFormatToolbar />

        <div className="studio-canvas-area">
          {store.viewMode === '2d' && <DesignCanvas />}

          {store.viewMode === '3d' && (
            <Suspense fallback={
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%' }}>
                <div style={{ color: '#64748b', fontSize: 14 }}>Loading 3D View...</div>
              </div>
            }>
              <ThreeJSView />
            </Suspense>
          )}

          {store.viewMode === 'sld' && <SLDView />}

          {store.viewMode === 'cad' && (
            <Suspense fallback={
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%' }}>
                <div style={{ color: '#64748b', fontSize: 14 }}>Loading CAD Editor...</div>
              </div>
            }>
              <CADEditorView />
            </Suspense>
          )}
        </div>

        <RightPanel />
      </div>

      {/* Mobile bottom navigation — only visible on small screens (CSS controlled) */}
      <nav className="studio-mobile-nav" aria-label="Studio navigation">
        <button
          className={`mobile-nav-btn ${store.mobileDrawer === 'tools' ? 'active' : ''}`}
          onClick={() => store.setMobileDrawer(store.mobileDrawer === 'tools' ? null : 'tools')}
        >
          <Wrench size={20} />
          <span>Tools</span>
        </button>

        <div className="mobile-nav-views">
          {(['2d', '3d', 'sld', 'cad'] as const).map(mode => (
            <button
              key={mode}
              className={`mobile-nav-view-btn ${store.viewMode === mode ? 'active' : ''}`}
              onClick={() => store.setViewMode(mode)}
            >
              {mode.toUpperCase()}
            </button>
          ))}
        </div>

        <button
          className={`mobile-nav-btn ${store.mobileDrawer === 'properties' ? 'active' : ''}`}
          onClick={() => store.setMobileDrawer(store.mobileDrawer === 'properties' ? null : 'properties')}
        >
          <SlidersHorizontal size={20} />
          <span>Details</span>
        </button>
      </nav>
    </div>
  );
}
