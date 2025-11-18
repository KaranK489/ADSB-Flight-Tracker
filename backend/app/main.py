from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

app = FastAPI(version="1.0.0")

# Add CORS middleware for frontend integration
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/")
async def root():
    return {"message": "ads-b tracking and collision warning backend"}
