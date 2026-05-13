import certifi
from pymongo import MongoClient, ASCENDING
from motor.motor_asyncio import AsyncIOMotorClient
import os
from dotenv import load_dotenv

load_dotenv()

MONGO_URI = os.getenv("MONGO_URI")
_TLS_CA = certifi.where()

# Sync client — used by all existing endpoints
client = MongoClient(MONGO_URI, tlsCAFile=_TLS_CA)
db = client["schoolDB"]

students = db["students"]
results = db["results"]
teachers = db["teachers"]
subjects = db["subjects"]
classes = db["classes"]
settings = db["settings"]

# Async client — used by login endpoint and audit logs
_async_client = AsyncIOMotorClient(MONGO_URI, tlsCAFile=_TLS_CA)
_async_db = _async_client["schoolDB"]

async_teachers = _async_db["teachers"]
audit_logs = _async_db["audit_logs"]


async def ensure_indexes():
    await async_teachers.create_index([("teacher_id", ASCENDING)], unique=True)
    await async_teachers.create_index([("email", ASCENDING)])
    await audit_logs.create_index([("teacher_id", ASCENDING)])
    await audit_logs.create_index([("timestamp", ASCENDING)])
    await audit_logs.create_index([("ip_address", ASCENDING)])