#!/usr/bin/env bash

set -e  # exit immediately on error

echo ""
echo "🚀 Starting ADS-B Tracking System..."
echo "===================================="

# Rebuild and start containers in detached mode
docker compose up -d --build > /dev/null

echo ""
echo "✅ Containers are up and running!"
echo ""
# echo "🌐 Frontend: http://localhost:3000"
echo "🛰️  Backend:  http://localhost:8000"
echo ""
echo "To view logs:   docker compose logs -f"
echo "To stop system: docker compose down"
echo ""
