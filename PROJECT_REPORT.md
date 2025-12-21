# Real-time ADS-B Tracking and Collision Warning System - Technical Report

## Executive Summary

This project extends the Real-Time ADS-B Tracking and Collision Warning System with significant enhancements to detection intelligence, system performance, and user experience. The system provides real-time visualization of aircraft activity using live flight data from a Raspberry Pi-based ADS-B receiver (dump1090) and initially from the OpenSky Network API, implementing advanced collision detection algorithms and comprehensive monitoring capabilities. Key improvements include backend-optimized collision detection, session recording and replay functionality, geofencing with automated alerts, and a modern 3D visualization interface built on Mapbox and deck.gl.

---

## 1. Introduction

### 1.1 Background

Air traffic monitoring and collision detection are critical components of modern aviation safety systems. With the increasing volume of air traffic, real-time tracking and predictive collision warning systems have become essential tools for air traffic controllers and aviation researchers. This project builds upon a baseline system to create an enhanced platform for real-time air traffic analytics.

### 1.2 Objectives

The primary objectives of this project are:

- **Enhanced Detection Intelligence**: Implement and refine collision detection algorithms using CPA (Closest Point of Approach) methodology with configurable risk assessment parameters
- **Performance Optimization**: Migrate computationally intensive collision detection logic to the backend to improve frontend responsiveness and enable handling of larger aircraft datasets
- **Data Persistence and Analysis**: Enable recording of live traffic sessions for offline analysis, replay, and future machine learning model training
- **Geofencing and Monitoring**: Implement automated geofencing capabilities with real-time alerts for aircraft entering and leaving designated airspace boundaries
- **Modern Visualization**: Provide an intuitive 3D web-based interface for real-time aircraft tracking with interactive controls and visual feedback

---

## 2. System Architecture

### 2.1 High-Level Architecture

The system follows a three-tier architecture consisting of:

1. **Frontend Layer**: React-based web application providing real-time visualization and user interaction
2. **Backend Layer**: FastAPI-based REST API and WebSocket server handling data processing and collision detection
3. **Data Layer**: PostgreSQL database for raw data logging and IndexedDB for client-side session storage

### 2.2 Technology Stack

**Backend:**
- **FastAPI**: High-performance asynchronous web framework for REST endpoints and WebSocket connections
- **Python**: Core collision detection algorithms and data processing logic
- **PostgreSQL**: Persistent storage for raw OpenSky API responses and historical data
- **psycopg2**: Database connectivity with JSON support for complex data structures

**Frontend:**
- **React 18**: Component-based UI framework with TypeScript for type safety
- **Mapbox GL JS**: High-performance map rendering and geographic visualization
- **deck.gl**: GPU-accelerated 3D visualization layers for aircraft trajectories and markers
- **IndexedDB**: Client-side database for session recording and replay functionality
- **WebSocket API**: Real-time bidirectional communication with backend

**Data Sources:**
- **Raspberry Pi with dump1090**: Primary data source using a local ADS-B receiver for real-time aircraft tracking
- **OpenSky Network API**: Initial data source used during development to unblock feature implementation

### 2.3 Data Source Evolution

**Initial Development Phase:**
During the initial development phase, the system utilized the OpenSky Network API as the primary data source. This approach allowed the team to unblock development work and begin implementing core features without waiting for hardware setup. The OpenSky API provided immediate access to live ADS-B data, enabling rapid prototyping of collision detection algorithms, visualization components, and system architecture.

**Production Deployment:**
Once access to hardware was obtained, the system migrated to a Raspberry Pi-based ADS-B receiver running dump1090. This local data source provides several advantages:
- **Reduced Latency**: Direct local data acquisition eliminates network API call overhead
- **No Rate Limits**: Unrestricted data access compared to API rate limiting constraints
- **Cost Efficiency**: No dependency on external API services or authentication credentials
- **Data Ownership**: Complete control over data collection and storage
- **Extended Coverage**: Ability to capture aircraft that may not be reported to OpenSky Network

The backend architecture was designed with abstraction layers that allow seamless switching between data sources, ensuring that the migration from OpenSky to dump1090 required minimal code changes while maintaining all existing functionality.

### 2.4 Data Flow

The system operates on a continuous data pipeline:

1. **Data Acquisition**: Backend WebSocket server receives aircraft data from either the dump1090 receiver (via local network) or OpenSky Network API based on configuration
2. **Data Processing**: Raw aircraft data is parsed, validated, and transformed into structured aircraft objects
3. **Collision Detection**: Backend processes aircraft pairs through CPA algorithm with configurable parameters
4. **Data Streaming**: Processed aircraft data and collision warnings are streamed to frontend via WebSocket
5. **Visualization**: Frontend renders aircraft positions, trajectories, and warnings on 3D map interface
6. **Data Logging**: Raw aircraft data is asynchronously logged to PostgreSQL for historical analysis
7. **Session Recording**: Frontend optionally records snapshots to IndexedDB for later replay

---

## 3. Core Features

### 3.1 Real-Time Aircraft Tracking

The system provides continuous monitoring of aircraft positions using live ADS-B data from a Raspberry Pi-based dump1090 receiver (or OpenSky Network API during initial development). The frontend receives periodic snapshots of aircraft states via WebSocket connections, enabling smooth real-time updates without polling overhead. Aircraft are displayed as interactive markers on a 3D map with color-coded visualization based on aircraft type, altitude, and status.

**Key Capabilities:**
- Dynamic geographic bounds adjustment through WebSocket messages
- Adaptive trajectory rendering with configurable detail levels based on view radius and aircraft density
- Aircraft filtering by type, altitude range, and ground status
- Interactive selection and highlighting of individual aircraft with metadata display

### 3.2 Backend-Optimized Collision Detection

A significant architectural improvement involves migrating collision detection computation from the frontend to the backend. This optimization provides several benefits:

**Performance Benefits:**
- Reduced frontend computational load, enabling smoother rendering and interaction
- Ability to handle larger aircraft datasets without browser performance degradation
- Consistent detection logic across all clients
- Centralized algorithm updates and maintenance

**Implementation:**
The backend exposes a REST endpoint (`/api/detect-collisions`) that accepts aircraft state arrays and collision detection settings. The endpoint executes the CPA algorithm server-side and returns structured collision warnings with risk assessments. This design allows the frontend to focus on visualization while leveraging backend computational resources.

### 3.3 Collision Detection Algorithm

The system implements a sophisticated CPA-based collision detection algorithm with multiple filtering stages:

**Algorithm Components:**

1. **Trajectory Prediction**: Projects aircraft positions forward in time using current velocity, heading, and vertical rate, accounting for trajectory uncertainty through configurable cone half-angle parameters

2. **CPA Calculation**: Computes the closest point of approach between aircraft pairs using a two-stage approach:
   - Coarse-grained search with larger time steps to identify potential conflict regions
   - Fine-grained refinement around identified regions for precise CPA determination

3. **Filtering Logic**: Applies multiple filters to reduce false positives:
   - **Spatial Filtering**: Pre-filters aircraft pairs based on maximum travel distance within prediction horizon
   - **Parallel Path Detection**: Identifies and excludes aircraft on parallel trajectories with maintained separation
   - **Divergence Detection**: Filters out aircraft pairs that are moving away from each other
   - **Landing Scenario Handling**: Special handling for aircraft in landing phases to reduce false alarms

4. **Risk Assessment**: Calculates collision risk percentages based on:
   - Horizontal and vertical separation at CPA
   - Time to CPA
   - Configurable sensitivity parameters for distance and time factors
   - Risk scores are normalized to a 0-85% scale to prevent over-alerting

**Configurable Parameters:**
- Maximum horizontal separation (nautical miles)
- Maximum vertical separation (feet)
- Prediction horizon (seconds)
- Cone half-angle for trajectory uncertainty (degrees)
- Distance and time sensitivity factors

### 3.4 Session Recording and Replay

The system includes comprehensive session recording and replay capabilities for offline analysis and training data collection:

**Recording Functionality:**
- **Session Management**: Users can create named recording sessions that capture aircraft states and collision warnings at regular intervals
- **Client-Side Storage**: Recordings are stored locally using IndexedDB, providing persistent storage without backend dependencies
- **Snapshot Capture**: Each snapshot includes complete aircraft state arrays and associated collision warnings with timestamps
- **Export/Import**: Sessions can be exported as JSON files for sharing or backup, and imported for playback on other instances

**Replay Functionality:**
- **Timeline Navigation**: Interactive timeline slider for seeking to specific moments in recorded sessions
- **Playback Controls**: Standard media controls including play, pause, stop, and skip forward/backward
- **Variable Speed Playback**: Support for playback speeds ranging from 0.5x to 8x for efficient analysis
- **Synchronized Visualization**: Replay mode maintains full visualization capabilities including collision warnings, trajectory rendering, and aircraft selection
- **Session Metadata**: Display of session information including duration, snapshot count, and unique aircraft count

This feature enables researchers and analysts to review historical traffic patterns, validate collision detection algorithms, and prepare datasets for machine learning model training.

### 3.5 Geofencing and Airspace Monitoring

The system implements automated geofencing capabilities with real-time alert generation for aircraft entering and leaving designated airspace boundaries:

**Geofence Modes:**

1. **Circular Geofence**: Defines a circular boundary centered on the current map view with configurable radius
2. **Bounds Geofence**: Defines a rectangular boundary using latitude/longitude coordinates with lock/unlock functionality

**Alert System:**
- **Entry Alerts**: Generated when aircraft cross into the geofence boundary from outside
- **Exit Alerts**: Generated when aircraft leave the geofence boundary
- **Distance Calculation**: Each alert includes the distance from the geofence center or boundary
- **Alert Management**: Alert history is maintained with configurable maximum count, and alerts can be manually cleared
- **Visual Indicators**: Alert count badges and visual highlighting of geofence boundaries on the map

**Use Cases:**
- Monitoring aircraft activity within specific geographic regions
- Tracking aircraft entering or leaving controlled airspace
- Analyzing traffic patterns around airports or restricted areas
- Automated surveillance of designated monitoring zones

### 3.6 Data Logging and Persistence

The backend implements comprehensive data logging for historical analysis and system auditing:

**Raw Data Logging:**
- All aircraft data (from dump1090 or OpenSky API) is asynchronously logged to PostgreSQL database
- Logging operations are performed in background threads to avoid blocking real-time data pipeline
- Each log entry includes timestamp, geographic bounds used for query (when applicable), and complete raw data response
- Database schema supports efficient querying and analysis of historical data
- The logging system abstracts data source differences, ensuring consistent storage regardless of input source

**Benefits:**
- Enables retrospective analysis of air traffic patterns
- Provides data for machine learning model training
- Supports system debugging and performance analysis
- Creates audit trail for research and compliance purposes

---

## 4. Implementation Details

### 4.1 Backend Architecture

The backend is built on FastAPI, leveraging Python's asyncio capabilities for concurrent request handling. The WebSocket endpoint (`/ws/aircraft`) maintains persistent connections with clients, dynamically adjusting geographic bounds based on client requests. The collision detection endpoint (`/api/detect-collisions`) processes batch requests efficiently, enabling frontend to offload computation.

**Key Design Decisions:**
- Asynchronous database operations using thread pools to prevent event loop blocking
- Abstraction layer for data source integration, allowing seamless switching between dump1090 and OpenSky API
- Rate limiting on OpenSky API requests (when used) to respect service constraints
- Error handling and graceful degradation to maintain system availability
- Structured logging for monitoring and debugging

### 4.2 Frontend Architecture

The frontend is organized as a component-based React application with clear separation of concerns:

**Component Structure:**
- **MapView**: Core visualization component integrating Mapbox and deck.gl layers
- **AircraftControls**: Filtering and display controls for aircraft types and properties
- **CollisionSettingsPanel**: Configuration interface for collision detection parameters
- **CollisionWarningsPanel**: Display and management of collision warnings with risk-based color coding
- **RecordingPanel**: Session recording interface with session management
- **PlaybackControls**: Replay interface with timeline and speed controls

**State Management:**
- React hooks for local component state
- Shared state through context and callback props
- Efficient re-rendering through memoization and selective updates

### 4.3 Visualization Pipeline

The visualization system uses a multi-layer approach:

1. **Base Map Layer**: Mapbox GL provides the underlying geographic context
2. **Aircraft Markers Layer**: deck.gl ScatterplotLayer renders aircraft positions with dynamic styling
3. **Trajectory Layer**: deck.gl PathLayer displays historical flight paths with adaptive detail
4. **Geofence Layer**: Custom rendering of geofence boundaries with visual indicators
5. **Collision Warning Layer**: Visual connections between aircraft pairs with risk-based coloring

**Performance Optimizations:**
- Adaptive trajectory point reduction based on view radius and aircraft density
- Efficient data structures for fast spatial queries
- GPU-accelerated rendering through deck.gl
- Debounced updates to prevent excessive re-renders

---

## 5. Results and Discussion

### 5.1 System Performance

The migration of collision detection to the backend has resulted in significant performance improvements. The frontend can now handle larger aircraft datasets (200+ aircraft) without noticeable lag, while maintaining smooth map interactions and real-time updates. The WebSocket-based architecture ensures low-latency data delivery with minimal overhead.

### 5.2 Feature Effectiveness

**Collision Detection:**
The CPA-based algorithm provides reliable collision prediction with configurable sensitivity. The multi-stage filtering approach effectively reduces false positives while maintaining detection of genuine collision risks. The risk scoring system provides actionable information for operators.

**Session Recording:**
The recording and replay functionality enables comprehensive analysis of historical traffic patterns. The ability to export and import sessions facilitates collaboration and data sharing. Variable speed playback allows efficient review of long-duration sessions.

**Geofencing:**
The geofencing system provides reliable monitoring of aircraft entering and leaving designated areas. The dual-mode approach (circular and bounds) accommodates various use cases. Alert management ensures operators are informed of relevant events without information overload.

### 5.3 Limitations and Future Enhancements

**Current Limitations:**
- Collision detection assumes linear trajectory projection; does not account for planned route changes or ATC instructions
- Geofencing alerts are generated client-side; could benefit from backend persistence and historical analysis
- Session storage is limited to client-side IndexedDB; large-scale data management would require backend storage

**Planned Enhancements:**
- Integration of machine learning models for enhanced collision prediction accuracy
- Backend geofence management with persistent alert history
- Advanced trajectory prediction incorporating flight plans and weather data
- Multi-user collaboration features with shared sessions and annotations
- Performance metrics dashboard for system monitoring

---

## 6. Team Contributions

### Sanath Nair
Backend architecture design, collision detection algorithm implementation, database schema design, WebSocket implementation, performance optimization, system integration.

### Karan Kashyap
Frontend architecture, React component development, Mapbox/deck.gl integration, visualization pipeline optimization, user interface design, session recording implementation.

### Dev Patel
Collision detection algorithm refinement, backend API development, data processing logic, testing and validation, documentation.

### Vraj Patel
Geofencing implementation, alert system development, frontend state management, playback controls, UI/UX improvements, feature integration.

---

## 7. Conclusion

This project successfully extends the baseline ADS-B tracking system with significant enhancements in detection intelligence, performance, and functionality. The migration of collision detection to the backend, combined with comprehensive session recording and geofencing capabilities, creates a robust platform for real-time air traffic analytics. The system demonstrates effective use of modern web technologies and distributed architecture patterns to deliver a responsive, feature-rich application.

The modular architecture and comprehensive feature set provide a solid foundation for future enhancements, including machine learning integration and advanced analytics capabilities. The system serves as an effective testbed for research into predictive safety systems and intelligent airspace monitoring.

---

## 8. References

- dump1090 ADS-B Decoder: https://github.com/flightaware/dump1090
- OpenSky Network API Documentation: https://openskynetwork.github.io/opensky-api/
- Mapbox GL JS Documentation: https://docs.mapbox.com/mapbox-gl-js/
- deck.gl Documentation: https://deck.gl/docs
- FastAPI Documentation: https://fastapi.tiangolo.com/
- React Documentation: https://react.dev/
- PostgreSQL Documentation: https://www.postgresql.org/docs/

---

## Appendix: System Configuration

### Deployment Architecture

The system is containerized using Docker Compose, enabling consistent deployment across environments:

- **Backend Container**: FastAPI application with Python runtime
- **Frontend Container**: Nginx-served React application
- **PostgreSQL Container**: Database service with persistent volume storage

### Environment Configuration

Backend configuration supports:
- Database connection strings (PostgreSQL)
- Data source configuration (dump1090 endpoint or OpenSky API credentials)
- OpenSky API rate limiting parameters (when using OpenSky as data source)
- CORS configuration for frontend origins

Frontend configuration includes:
- Mapbox access token
- WebSocket endpoint URLs
- Default collision detection parameters

