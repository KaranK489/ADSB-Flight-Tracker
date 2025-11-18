import { useState } from 'react'
import './App.css'

function App() {
  const [count, setCount] = useState(0)

  return (
    <div className="app">
      <header className="app-header">
        <h1>ADS-B Tracking and Collision Warning System</h1>
      </header>
      
      <main className="app-main">
        <div className="content">
          <h2>Real-Time Aircraft Tracking</h2>
          <p>Frontend boilerplate ready for implementation</p>
          
          <div className="features">
            <div className="feature-card">
              <h3>🛩️ Real-Time Tracking</h3>
              <p>Live ADS-B data from OpenSky Network</p>
            </div>
            
            <div className="feature-card">
              <h3>⚠️ Collision Detection</h3>
              <p>CPA-based warning system</p>
            </div>
            
            <div className="feature-card">
              <h3>📊 Data Recording</h3>
              <p>Record and replay sessions</p>
            </div>
            
            <div className="feature-card">
              <h3>🗺️ 3D Visualization</h3>
              <p>Mapbox & deck.gl integration</p>
            </div>
          </div>
          
          <div className="counter-demo">
            <button onClick={() => setCount((count) => count + 1)}>
              Count: {count}
            </button>
          </div>
        </div>
      </main>
    </div>
  )
}

export default App
