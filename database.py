from pymongo import MongoClient
import os
from dotenv import load_dotenv

load_dotenv()

client = MongoClient(os.getenv("MONGO_URI"))
db = client["schoolDB"]

students = db["students"]
results = db["results"]
teachers = db["teachers"]
