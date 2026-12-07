import os
from dotenv import load_dotenv

PROJECT_ROOT = os.path.dirname(os.path.abspath(__file__))
load_dotenv(os.path.join(PROJECT_ROOT, ".env"))

from backend.app import create_app

application = create_app(os.getenv("FLASK_ENV", "production"))
app = application
