import { useEffect, useState } from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import StudioPage from './pages/solar-designer/StudioPage';
import LandingPage from './pages/LandingPage';
import CrmDashboard from './pages/crm/CrmDashboard';

function App() {
  const [butterfly, setButterfly] = useState(false);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Ignore if typing in an input or textarea
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key.toLowerCase() === 'k') {
        setButterfly(b => !b);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  useEffect(() => {
    if (butterfly) {
      document.body.classList.add('butterfly-mode');
    } else {
      document.body.classList.remove('butterfly-mode');
    }
  }, [butterfly]);
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/crm" element={<CrmDashboard />} />
        <Route path="/customers" element={<CrmDashboard />} />
        <Route path="/studio" element={<StudioPage />} />
        <Route path="/studio/:projectId" element={<StudioPage />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
