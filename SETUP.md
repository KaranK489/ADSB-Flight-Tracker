# Development Setup Guide

## Requirements

- Docker - [Installation Guide](https://docs.docker.com/get-docker/)

## Getting Started

1. **Clone the repository and navigate to it**:

   ```bash
   git clone <URL>
   cd group_18_project
   ```

2. **Make the start script executable**:

   ```bash
   chmod +x scripts/start.sh
   ```

## Usage

1. **Start the application**:

   ```bash
   ./scripts/start.sh
   ```

   Or manually:

   ```bash
   docker compose up -d --build
   ```
2. **Run frontend**:

   ```bash
   cd frontend
   npm run dev
   ```
2. **Access the backend**:

   - Backend API: http://localhost:8000
   - API Documentation: http://localhost:8000/docs
  

3. **Stop the application**:

   ```bash
   docker compose down
   ```
