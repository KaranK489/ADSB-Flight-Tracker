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

3. **Set up environment variables**:

   Create a `.env` file in the `backend/` directory:

   ```bash
   cp backend/.env.example backend/.env
   ```

   For local development, the default `DATABASE_URL` in `.env.example` should work with Docker Compose.

   For production (Supabase), update `DATABASE_URL` in `.env` with your Supabase **session pooler** connection string:

   ```
   DATABASE_URL=postgresql://user:password@host:port/dbname
   ```

   **Important:** You must use the **session pooler** URL (not the direct connection URL) for Supabase. You can find your Supabase connection parameters in the Supabase dashboard under Project Settings > Database. Look for the "Connection string" section and select "Session mode" (not "Transaction mode" or "Direct connection").

## Usage

1. **Start the application**:

   ```bash
   ./scripts/start.sh
   ```

   Or manually:

   ```bash
   docker compose up -d --build
   ```

2. **Access the backend**:

   - Backend API: http://localhost:8000
   - API Documentation: http://localhost:8000/docs
   - Frontend: http://localhost:3000

3. **Stop the application**:

   ```bash
   docker compose down
   ```
