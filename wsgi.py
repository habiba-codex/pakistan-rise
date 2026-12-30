"""WSGI entry point for production hosts (e.g. PythonAnywhere)."""
import os
import sys

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
if BASE_DIR not in sys.path:
    sys.path.insert(0, BASE_DIR)

# Minimal .env loader (no extra dependency required).
env_path = os.path.join(BASE_DIR, '.env')
if os.path.exists(env_path):
    with open(env_path, 'r', encoding='utf-8') as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith('#') or '=' not in line:
                continue
            k, v = line.split('=', 1)
            k = k.strip()
            v = v.strip().strip('"').strip("'")
            if k and k not in os.environ:
                os.environ[k] = v

from backend.app import app as application, init_db, seed_db, ensure_initial_admin

# WSGI hosts import this module instead of running __main__, so initialize
# the SQLite schema and optional first admin here.
init_db()
if os.environ.get('DISABLE_SEED') != '1':
    seed_db()
ensure_initial_admin()
