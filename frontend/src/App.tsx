import { useState, useEffect, useCallback } from 'react'
import './App.css'
import MapView from './components/MapView'
import CollisionWarningsPanel from './components/CollisionWarningsPanel'
import CollisionSettingsPanel from './components/CollisionSettingsPanel'
import { RecordingPanel } from './components/RecordingPanel'
import { PlaybackControls } from './components/PlaybackControls'
import { Aircraft, AircraftType } from './types/aircraft'
import { classifyAircraftType } from './utils/aircraftUtils'
import { 
  detectCollisions, 
  CollisionWarning, 
  CollisionSettings 
} from './utils/collisionDetection'
import { sessionRecorder, RecordedSession } from './utils/sessionRecorder'
import { sessionPlayer } from './utils/sessionPlayer'

// Mapbox token NEED TO ADD
const MAPBOX_TOKEN = import.meta.env.VITE_MAPBOX_TOKEN || 'pk.eyJ1IjoiZXhhbXBsZSIsImEiOiJjbGV4YW1wbGUifQ.example';

function App() {
  const [aircraft, setAircraft] = useState<Aircraft[]>([]);
  const [flightPaths, setFlightPaths] = useState<Map<string, number[][]>>(new Map());
  const [selectedTypes, setSelectedTypes] = useState<Set<AircraftType>>(
    new Set([
      AircraftType.LARGE_JET,
      AircraftType.SMALL_JET,
      AircraftType.LIGHT_AIRCRAFT,
      AircraftType.ROTARY_WING,
      AircraftType.MILITARY,
      AircraftType.UNKNOWN
    ])
  );
  const [showLabels, setShowLabels] = useState(true);
  const [showTrajectories, setShowTrajectories] = useState(true);
  const [showFlightPaths, setShowFlightPaths] = useState(true);
  const [selectedAircraft, setSelectedAircraft] = useState<Aircraft | null>(null);
  const [collisionWarnings, setCollisionWarnings] = useState<CollisionWarning[]>([]);
  const [selectedWarning, setSelectedWarning] = useState<CollisionWarning | null>(null);
  const [collisionSettings, setCollisionSettings] = useState<CollisionSettings>({
    maxHorizontalSeparation: 2000, 
    maxVerticalSeparation: 1000, 
    predictionHorizon: 60, 
    coneHalfAngle: 15,
    distanceSensitivity: 500,
    timeSensitivity: 120 
  });
  const [isReplayMode, setIsReplayMode] = useState(false);

  // Initialize IndexedDB on mount
  useEffect(() => {
    sessionRecorder.initDB().catch(console.error);
  }, []);

  useEffect(() => {
    // Skip fetching if in replay mode
    if (isReplayMode) return;

    const fetchAircraftData = async () => {
      try {
        // TODO: Replace with actual backend API call
        // const response = await fetch('http://localhost:8000/api/aircraft');
        // const data = await response.json();
        
        // Demo data for testing
        const demoAircraft: Aircraft[] = generateDemoAircraft(20);
        setAircraft(demoAircraft);
        
        // Update flight paths
        updateFlightPaths(demoAircraft);

        // Detect collisions
        const warnings = detectCollisions(demoAircraft, collisionSettings);
        setCollisionWarnings(warnings);

        // Record snapshot if recording
        const recordingStatus = sessionRecorder.getRecordingStatus();
        if (recordingStatus.isRecording) {
          sessionRecorder.recordSnapshot(demoAircraft, warnings);
        }
      } catch (error) {
        console.error('Error fetching aircraft data:', error);
      }
    };

    fetchAircraftData();

    const interval = setInterval(fetchAircraftData, 5000);

    return () => clearInterval(interval);
  }, [collisionSettings, isReplayMode]);

  const updateFlightPaths = (aircraftData: Aircraft[]) => {
    setFlightPaths(prev => {
      const updated = new Map(prev);
      
      aircraftData.forEach(ac => {
        const existingPath = updated.get(ac.icao24) || [];
        const newPoint: number[] = [
          ac.position.longitude,
          ac.position.latitude,
          ac.position.altitude
        ];
        
        const updatedPath = [...existingPath, newPoint].slice(-50);
        updated.set(ac.icao24, updatedPath);
      });
      
      return updated;
    });
  };

  const handleTypeToggle = useCallback((type: AircraftType) => {
    setSelectedTypes(prev => {
      const updated = new Set(prev);
      if (updated.has(type)) {
        updated.delete(type);
      } else {
        updated.add(type);
      }
      return updated;
    });
  }, []);

  const handleAircraftSelect = useCallback((aircraft: Aircraft | null) => {
    setSelectedAircraft(aircraft);
  }, []);

  const handleLoadSession = useCallback((session: RecordedSession | null) => {
    if (session) {
      setIsReplayMode(true);
      sessionPlayer.loadSession(session);
      
      // Set up playback callback
      sessionPlayer.onSnapshot((replayAircraft, replayWarnings) => {
        setAircraft(replayAircraft);
        setCollisionWarnings(replayWarnings);
        updateFlightPaths(replayAircraft);
      });
      
      // Play first snapshot immediately
      sessionPlayer.play();
    }
  }, []);

  const handleExitReplay = useCallback(() => {
    sessionPlayer.stop();
    sessionPlayer.unload();
    setIsReplayMode(false);
    setAircraft([]);
    setFlightPaths(new Map());
    setCollisionWarnings([]);
  }, []);

  const filteredAircraft = aircraft.filter(ac => selectedTypes.has(ac.type));

  return (
    <div className="app">
      <header className="app-header">
        <h1>Real-Time Aircraft Tracking</h1>
        <p className="subtitle">ADS-B Live Visualization with Flight Path Prediction</p>
      </header>
      
      <main className="app-main">
        <MapView
          aircraft={filteredAircraft}
          flightPaths={flightPaths}
          filter={{ types: selectedTypes }}
          showLabels={showLabels}
          showTrajectories={showTrajectories}
          showFlightPaths={showFlightPaths}
          mapboxToken={MAPBOX_TOKEN}
          onAircraftSelect={handleAircraftSelect}
        />
        
        <CollisionWarningsPanel
          warnings={collisionWarnings}
          onSelectWarning={setSelectedWarning}
          selectedWarning={selectedWarning}
        />

        <CollisionSettingsPanel
          settings={collisionSettings}
          onSettingsChange={setCollisionSettings}
          selectedTypes={selectedTypes}
          onTypeToggle={handleTypeToggle}
          aircraftCount={filteredAircraft.length}
          showLabels={showLabels}
          onToggleLabels={() => setShowLabels(!showLabels)}
          showTrajectories={showTrajectories}
          onToggleTrajectories={() => setShowTrajectories(!showTrajectories)}
          showFlightPaths={showFlightPaths}
          onToggleFlightPaths={() => setShowFlightPaths(!showFlightPaths)}
        />

        <RecordingPanel 
          onLoadSession={handleLoadSession}
          isReplayMode={isReplayMode}
        />

        {isReplayMode && (
          <PlaybackControls onExit={handleExitReplay} />
        )}

        {selectedAircraft && (
          <div className="aircraft-info-panel">
            <button 
              className="close-btn"
              onClick={() => setSelectedAircraft(null)}
            >
              ✕
            </button>
            <h2>Aircraft Details</h2>
            <div className="info-grid">
              <div className="info-item">
                <span className="label">Callsign:</span>
                <span className="value">{selectedAircraft.callsign.trim() || selectedAircraft.icao24}</span>
              </div>
              <div className="info-item">
                <span className="label">ICAO24:</span>
                <span className="value">{selectedAircraft.icao24}</span>
              </div>
              <div className="info-item">
                <span className="label">Type:</span>
                <span className="value">{selectedAircraft.type}</span>
              </div>
              <div className="info-item">
                <span className="label">Altitude:</span>
                <span className="value">{Math.round(selectedAircraft.position.altitude * 3.28084)} ft</span>
              </div>
              <div className="info-item">
                <span className="label">Speed:</span>
                <span className="value">{Math.round(selectedAircraft.velocity * 1.94384)} kts</span>
              </div>
              <div className="info-item">
                <span className="label">Heading:</span>
                <span className="value">{Math.round(selectedAircraft.heading)}°</span>
              </div>
              <div className="info-item">
                <span className="label">Vertical Rate:</span>
                <span className="value">{Math.round(selectedAircraft.verticalRate * 196.85)} ft/min</span>
              </div>
              <div className="info-item">
                <span className="label">Status:</span>
                <span className={`value ${selectedAircraft.onGround ? 'on-ground' : 'airborne'}`}>
                  {selectedAircraft.onGround ? 'ON GROUND' : 'AIRBORNE'}
                </span>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  )
}

//just generated data for demo
function generateDemoAircraft(count: number): Aircraft[] {
  const aircraft: Aircraft[] = [];
  const types = [1, 2, 3, 4, 5, 6, 7];
  
  for (let i = 0; i < count; i++) {
    const lat = 35 + Math.random() * 10;
    const lon = -105 + Math.random() * 10;
    const category = types[Math.floor(Math.random() * types.length)];
    
    aircraft.push({
      icao24: `demo${i.toString().padStart(3, '0')}`,
      callsign: `FLT${Math.floor(Math.random() * 9999)}`,
      position: {
        latitude: lat,
        longitude: lon,
        altitude: 5000 + Math.random() * 10000
      },
      velocity: 100 + Math.random() * 200,
      heading: Math.random() * 360,
      verticalRate: (Math.random() - 0.5) * 10,
      onGround: Math.random() < 0.1,
      lastContact: Date.now() / 1000,
      type: classifyAircraftType(category),
      category
    });
  }
  
  return aircraft;
}

export default App
