import os
import sqlite3
import json
import hashlib
import secrets
import time
from datetime import datetime, timezone
from functools import wraps
from flask import Flask, request, jsonify, send_from_directory, g, abort
try:
    from flask_cors import CORS
except ImportError:
    CORS = None  # Same-origin deployments do not need Flask-Cors.
from werkzeug.security import generate_password_hash, check_password_hash

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
ROOT_DIR = os.path.dirname(BASE_DIR)
DB_PATH = os.environ.get('DATABASE_PATH', os.path.join(BASE_DIR, 'pakistan_rise.db'))
SECRET_KEY = os.environ.get('SECRET_KEY') or secrets.token_hex(32)
PORT = int(os.environ.get('PORT', 5000))

def load_env_file():
    env_path = os.path.join(ROOT_DIR, '.env')
    if not os.path.exists(env_path):
        return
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

load_env_file()
# re-read after env load
DB_PATH = os.environ.get('DATABASE_PATH', os.path.join(BASE_DIR, 'pakistan_rise.db'))
SECRET_KEY = os.environ.get('SECRET_KEY', SECRET_KEY)
PORT = int(os.environ.get('PORT', PORT))

app = Flask(__name__, static_folder=None)
ALLOWED_ORIGINS = [o.strip() for o in os.environ.get('ALLOWED_ORIGINS', 'http://127.0.0.1:5000,http://localhost:5000').split(',') if o.strip()]
if CORS is not None:
    CORS(app, supports_credentials=True, origins=ALLOWED_ORIGINS or ['http://127.0.0.1:5000'])

LOGIN_ATTEMPTS = {}

@app.before_request
def csrf_guard():
    # Basic CSRF guard for cookie-authenticated unsafe requests.
    if request.method in ('POST', 'PUT', 'PATCH', 'DELETE'):
        auth = request.headers.get('Authorization', '')
        if not auth.startswith('Bearer ') and request.cookies.get('pr_token'):
            origin = request.headers.get('Origin') or request.headers.get('Referer', '')
            host = request.host_url.rstrip('/')
            allowed = set(ALLOWED_ORIGINS) | {host}
            # Allow same-origin Referer when Origin is absent.
            if origin.startswith('http'):
                if not any(origin.startswith(a) for a in allowed):
                    return jsonify({'ok': False, 'error': 'Invalid request origin.'}), 403

def get_db():
    if 'db' not in g:
        conn = sqlite3.connect(DB_PATH)
        conn.row_factory = sqlite3.Row
        conn.execute('PRAGMA foreign_keys = ON')
        g.db = conn
    return g.db

@app.teardown_appcontext
def close_db(exc):
    db = g.pop('db', None)
    if db is not None:
        db.close()

def now_iso():
    return datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')

def parse_int(value, default=None, min_value=None, max_value=None):
    try:
        n = int(value)
    except Exception:
        return default
    if min_value is not None and n < min_value:
        return default
    if max_value is not None and n > max_value:
        return default
    return n

def today():
    return datetime.now(timezone.utc).strftime('%Y-%m-%d')

def uid(prefix='id'):
    return f"{prefix}_{secrets.token_hex(6)}"

def row_to_dict(row):
    if row is None:
        return None
    return dict(row)

def rows_to_dicts(rows):
    return [dict(r) for r in rows]

def parse_json_field(value, default):
    if value is None or value == '':
        return default
    if isinstance(value, (list, dict)):
        return value
    try:
        return json.loads(value)
    except Exception:
        return default

def user_public(u):
    if not u:
        return None
    d = dict(u)
    d.pop('password_hash', None)
    d['roles'] = parse_json_field(d.get('roles'), [])
    return d

def get_auth_user():
    auth = request.headers.get('Authorization', '')
    token = None
    if auth.startswith('Bearer '):
        token = auth[7:].strip()
    if not token:
        token = request.cookies.get('pr_token')
    if not token:
        return None
    db = get_db()
    row = db.execute('''
        SELECT u.* FROM sessions s
        JOIN users u ON u.id = s.user_id
        WHERE s.token = ? AND (s.expires_at IS NULL OR s.expires_at > ?)
    ''', (token, int(time.time()))).fetchone()
    return row

def require_auth(fn):
    @wraps(fn)
    def wrapper(*args, **kwargs):
        user = get_auth_user()
        if not user:
            return jsonify({'ok': False, 'error': 'Authentication required.'}), 401
        request.user = user
        return fn(*args, **kwargs)
    return wrapper

def require_admin(fn):
    @wraps(fn)
    def wrapper(*args, **kwargs):
        user = get_auth_user()
        if not user:
            return jsonify({'ok': False, 'error': 'Authentication required.'}), 401
        roles = parse_json_field(user['roles'], [])
        if 'admin' not in roles and user['role'] != 'admin':
            return jsonify({'ok': False, 'error': 'Admin access required.'}), 403
        request.user = user
        return fn(*args, **kwargs)
    return wrapper

SCHEMA = r"""
CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role TEXT DEFAULT 'buyer',
    roles TEXT DEFAULT '[]',
    city TEXT DEFAULT '',
    neighbourhood TEXT DEFAULT '',
    bio TEXT DEFAULT '',
    phone TEXT DEFAULT '',
    created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS businesses (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL,
    owner_name TEXT NOT NULL,
    name TEXT NOT NULL,
    category TEXT NOT NULL,
    city TEXT NOT NULL,
    image TEXT DEFAULT '',
    summary TEXT DEFAULT '',
    description TEXT DEFAULT '',
    goal INTEGER NOT NULL,
    raised INTEGER DEFAULT 0,
    min_investment INTEGER DEFAULT 0,
    use_of_funds TEXT DEFAULT '',
    status TEXT DEFAULT 'active',
    created_at TEXT NOT NULL,
    FOREIGN KEY(owner_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS investment_interests (
    id TEXT PRIMARY KEY,
    business_id TEXT NOT NULL,
    investor_id TEXT NOT NULL,
    investor_name TEXT NOT NULL,
    amount INTEGER NOT NULL,
    message TEXT NOT NULL,
    date TEXT NOT NULL,
    status TEXT DEFAULT 'pending',
    FOREIGN KEY(business_id) REFERENCES businesses(id) ON DELETE CASCADE,
    FOREIGN KEY(investor_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS products (
    id TEXT PRIMARY KEY,
    seller_id TEXT NOT NULL,
    seller_name TEXT NOT NULL,
    name TEXT NOT NULL,
    category TEXT NOT NULL,
    city TEXT NOT NULL,
    price INTEGER NOT NULL,
    image TEXT DEFAULT '',
    description TEXT DEFAULT '',
    stock INTEGER DEFAULT 0,
    rating REAL DEFAULT 5,
    reviews_count INTEGER DEFAULT 0,
    created_at TEXT NOT NULL,
    FOREIGN KEY(seller_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS reviews (
    id TEXT PRIMARY KEY,
    type TEXT NOT NULL,
    target_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    user_name TEXT NOT NULL,
    rating INTEGER NOT NULL,
    comment TEXT NOT NULL,
    date TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS orders (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    customer_name TEXT NOT NULL,
    phone TEXT NOT NULL,
    address TEXT NOT NULL,
    note TEXT DEFAULT '',
    total INTEGER NOT NULL,
    status TEXT DEFAULT 'placed',
    payment_method TEXT DEFAULT 'Cash on Delivery',
    payment_status TEXT DEFAULT 'pending',
    date TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS order_items (
    id TEXT PRIMARY KEY,
    order_id TEXT NOT NULL,
    product_id TEXT NOT NULL,
    name TEXT NOT NULL,
    price INTEGER NOT NULL,
    qty INTEGER NOT NULL,
    seller_id TEXT NOT NULL,
    seller_name TEXT NOT NULL,
    image TEXT DEFAULT '',
    FOREIGN KEY(order_id) REFERENCES orders(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS cart_items (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    product_id TEXT NOT NULL,
    qty INTEGER NOT NULL,
    UNIQUE(user_id, product_id),
    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY(product_id) REFERENCES products(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS cooks (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    kitchen_name TEXT NOT NULL,
    city TEXT NOT NULL,
    neighbourhood TEXT NOT NULL,
    area TEXT NOT NULL,
    bio TEXT DEFAULT '',
    image TEXT DEFAULT '',
    rating REAL DEFAULT 5,
    reviews_count INTEGER DEFAULT 0,
    pickup TEXT DEFAULT '',
    delivery TEXT DEFAULT '',
    specialties TEXT DEFAULT '[]',
    created_at TEXT NOT NULL,
    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS food_items (
    id TEXT PRIMARY KEY,
    cook_id TEXT NOT NULL,
    cook_name TEXT NOT NULL,
    kitchen_name TEXT NOT NULL,
    name TEXT NOT NULL,
    category TEXT NOT NULL,
    price INTEGER NOT NULL,
    image TEXT DEFAULT '',
    description TEXT DEFAULT '',
    serves TEXT DEFAULT '',
    available INTEGER DEFAULT 1,
    area TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY(cook_id) REFERENCES cooks(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS food_orders (
    id TEXT PRIMARY KEY,
    food_id TEXT NOT NULL,
    food_name TEXT NOT NULL,
    cook_id TEXT NOT NULL,
    customer_id TEXT NOT NULL,
    customer_name TEXT NOT NULL,
    qty INTEGER NOT NULL,
    total INTEGER NOT NULL,
    note TEXT DEFAULT '',
    fulfilment TEXT DEFAULT 'Pickup',
    area TEXT DEFAULT '',
    status TEXT DEFAULT 'pending',
    date TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY(food_id) REFERENCES food_items(id) ON DELETE CASCADE,
    FOREIGN KEY(cook_id) REFERENCES cooks(id) ON DELETE CASCADE,
    FOREIGN KEY(customer_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS skills (
    id TEXT PRIMARY KEY,
    seller_id TEXT NOT NULL,
    seller_name TEXT NOT NULL,
    title TEXT NOT NULL,
    category TEXT NOT NULL,
    city TEXT NOT NULL,
    price INTEGER NOT NULL,
    delivery_time TEXT NOT NULL,
    image TEXT DEFAULT '',
    description TEXT DEFAULT '',
    includes TEXT DEFAULT '[]',
    rating REAL DEFAULT 5,
    reviews_count INTEGER DEFAULT 0,
    level TEXT DEFAULT 'New',
    created_at TEXT NOT NULL,
    FOREIGN KEY(seller_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS skill_requests (
    id TEXT PRIMARY KEY,
    skill_id TEXT NOT NULL,
    seller_id TEXT NOT NULL,
    buyer_id TEXT NOT NULL,
    buyer_name TEXT NOT NULL,
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    budget INTEGER NOT NULL,
    status TEXT DEFAULT 'pending',
    date TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY(skill_id) REFERENCES skills(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS contact_messages (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL,
    subject TEXT NOT NULL,
    message TEXT NOT NULL,
    date TEXT NOT NULL,
    status TEXT DEFAULT 'open',
    created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS order_events (
    id TEXT PRIMARY KEY,
    order_id TEXT NOT NULL,
    status TEXT NOT NULL,
    note TEXT DEFAULT '',
    actor TEXT DEFAULT '',
    created_at TEXT NOT NULL,
    FOREIGN KEY(order_id) REFERENCES orders(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS interest_events (
    id TEXT PRIMARY KEY,
    interest_id TEXT NOT NULL,
    status TEXT NOT NULL,
    note TEXT DEFAULT '',
    actor TEXT DEFAULT '',
    created_at TEXT NOT NULL,
    FOREIGN KEY(interest_id) REFERENCES investment_interests(id) ON DELETE CASCADE
);
"""

def init_db():
    db = sqlite3.connect(DB_PATH)
    db.executescript(SCHEMA)
    cols = [r[1] for r in db.execute('PRAGMA table_info(investment_interests)').fetchall()]
    if 'created_at' not in cols:
        db.execute("ALTER TABLE investment_interests ADD COLUMN created_at TEXT DEFAULT ''")
        db.execute("UPDATE investment_interests SET created_at = date || 'T00:00:00Z' WHERE created_at = ''")
    db.commit()
    db.close()

def seed_db():
    db = sqlite3.connect(DB_PATH)
    db.row_factory = sqlite3.Row
    cur = db.cursor()
    count = cur.execute('SELECT COUNT(*) as c FROM users').fetchone()['c']
    if count > 0:
        db.close()
        return

    def mk_user(id, name, email, password, role, roles, city, neighbourhood, bio, phone):
        cur.execute('''INSERT INTO users (id,name,email,password_hash,role,roles,city,neighbourhood,bio,phone,created_at)
            VALUES (?,?,?,?,?,?,?,?,?,?,?)''',
            (id,name,email.lower(),generate_password_hash(password),role,json.dumps(roles),city,neighbourhood,bio,phone,now_iso()))

    mk_user('u_admin','Pakistan Rise Admin','admin@pakistanrise.pk','RiseAdmin@2026','admin',['admin'],'Islamabad','F-7','Platform administrator for Pakistan Rise.','0300-0000000')
    mk_user('u_inv1','Ahmed Raza','ahmed@example.com','RiseUser@2026','investor',['investor'],'Lahore','Gulberg','Investor focused on Pakistani SMEs and youth-led startups.','0321-4567890')
    mk_user('u_inv2','Sara Khan','sara@example.com','RiseUser@2026','investor',['investor'],'Karachi','DHA','Supporting women-led businesses across Pakistan.','0333-1234567')
    mk_user('u_ent1','Fatima Noor','fatima@example.com','RiseUser@2026','entrepreneur',['entrepreneur','seller'],'Multan','Cantt','Founder of Noor Handicrafts, promoting South Punjab artisans.','0300-7654321')
    mk_user('u_ent2','Usman Ali','usman@example.com','RiseUser@2026','entrepreneur',['entrepreneur'],'Faisalabad',"People's Colony",'Agri-tech enthusiast building solutions for small farmers.','0345-1122334')
    mk_user('u_sell1','Hassan Malik','hassan@example.com','RiseUser@2026','seller',['seller'],'Sialkot','Model Town','Maker of premium leather goods from Sialkot.','0301-9988776')
    mk_user('u_cook1','Ayesha Begum','ayesha@example.com','RiseUser@2026','cook',['cook'],'Lahore','Johar Town','Home cook sharing authentic Lahori flavours with love.','0322-5566778')
    mk_user('u_cook2','Bilal Hussain','bilal@example.com','RiseUser@2026','cook',['cook'],'Karachi','Gulshan-e-Iqbal','Passionate about Karachi biryani and home-style BBQ.','0312-3344556')
    mk_user('u_cook3','Sana Malik','sana@example.com','RiseUser@2026','cook',['cook'],'Islamabad','G-10','Home cook making fresh daily meals and snacks.','0331-2223344')
    mk_user('u_cook4','Hira Khan','hira@example.com','RiseUser@2026','cook',['cook'],'Rawalpindi','Saddar','Home cook specializing in snacks and homestyle food.','0342-7788990')
    mk_user('u_skill1','Zainab Tariq','zainab@example.com','RiseUser@2026','freelancer',['freelancer'],'Islamabad','G-11','Graphic designer helping Pakistani brands look world-class.','0334-6677889')
    mk_user('u_skill2','Ali Hamza','ali@example.com','RiseUser@2026','freelancer',['freelancer'],'Peshawar','University Town','Full-stack web developer building for local businesses.','0309-4455667')

    businesses = [
        ('b1','u_ent1','Fatima Noor','Noor Handicrafts','Handicrafts','Multan','/assets/images/business-noor-handicrafts.jpg','Handmade textiles and home decor made by local artisans.','Noor Handicrafts works with local artisans in Multan to produce handmade home decor and textile items. Funding will help improve production and packaging.',1500000,675000,25000,'60% materials & artisan wages, 25% packaging & branding, 15% marketing and delivery.','active','2026-03-10'),
        ('b2','u_ent2','Usman Ali','AgriSmart Punjab','Agri-Tech','Faisalabad','/assets/images/business-agri-smart-punjab.jpg','Soil-testing kits and simple guidance for small farmers.','AgriSmart Punjab provides low-cost soil testing kits and practical guidance for farmers. Funding will be used for kit production and field support.',2000000,900000,50000,'50% kit manufacturing, 30% field team, 20% distribution.','active','2026-02-22'),
        ('b3','u_ent1','Fatima Noor','Chai & Chapati Corner','Food & Beverage','Lahore','/assets/images/business-chai-chapati-corner.jpg','A small chai and breakfast spot for the local neighbourhood.','Chai & Chapati Corner serves fresh tea and breakfast items. Funding will help set up a small shop space and buy equipment.',800000,320000,20000,'45% shop setup, 35% equipment, 20% initial inventory.','active','2026-04-02'),
        ('b4','u_ent2','Usman Ali','EcoPack Pakistan','Sustainability','Karachi','/assets/images/business-ecopack-pakistan.jpg','Eco-friendly packaging for small food businesses and home sellers.','EcoPack Pakistan makes affordable eco-friendly packaging for local sellers. Funding will help expand the workshop and buy materials.',1200000,250000,30000,'55% machinery, 25% raw materials, 20% delivery and setup.','active','2026-04-15'),
        ('b5','u_ent2','Usman Ali','Lahore Tech Solutions','Technology','Lahore','/assets/images/business-tech-startup.jpg','Websites and apps for local businesses.','Lahore Tech Solutions builds simple websites and apps for shops and startups. Funding will be used to hire junior developers and buy equipment.',1800000,450000,40000,'50% team salaries, 30% equipment, 20% marketing.','active','2026-04-18'),
        ('b6','u_ent1','Fatima Noor','Glow Beauty Studio','Beauty & Wellness','Islamabad','/assets/images/business-beauty-salon.jpg','A women-led beauty studio for bridal and everyday services.','Glow Beauty Studio plans to open a clean, affordable beauty studio. Funding will cover setup, products, and training.',900000,210000,15000,'40% setup, 35% products/tools, 25% rent and training.','active','2026-04-20'),
        ('b7','u_sell1','Hassan Malik','StitchCraft Tailoring','Fashion','Karachi','/assets/images/business-tailoring-studio.jpg','Custom stitching and alteration service.','StitchCraft Tailoring offers quality stitching with reliable delivery times. Funding will be used for machines, fabric stock, and workspace setup.',700000,180000,10000,'50% machines, 30% fabric stock, 20% workshop setup.','active','2026-04-21'),
        ('b8','u_ent2','Usman Ali','FitZone Community Gym','Health & Fitness','Rawalpindi','/assets/images/business-fitness-gym.jpg','An affordable neighbourhood gym for youth and families.','FitZone aims to provide a clean and affordable gym for the local community. Funding will be used for equipment and rent.',2500000,600000,50000,'60% equipment, 25% rent/setup, 15% staff.','active','2026-04-22'),
        ('b9','u_ent1','Fatima Noor','Green Harvest Farm','Agriculture','Multan','/assets/images/business-organic-farm.jpg','Fresh vegetables supplied to local markets and homes.','Green Harvest Farm supplies fresh vegetables to local shops and homes. Funding will help expand irrigation, seeds, and transport.',1600000,350000,30000,'40% irrigation, 35% seeds/tools, 25% transport.','active','2026-04-23'),
        ('b10','u_sell1','Hassan Malik','FixIt Mobile Repair','Services','Peshawar','/assets/images/business-mobile-repair.jpg','Mobile repair and accessories shop.','FixIt Mobile Repair provides quick phone repair services and accessories. Funding will be used for tools, parts inventory, and shop setup.',600000,150000,10000,'45% parts inventory, 35% tools, 20% shop setup.','active','2026-04-24')
    ]
    cur.executemany('''INSERT INTO businesses (id,owner_id,owner_name,name,category,city,image,summary,description,goal,raised,min_investment,use_of_funds,status,created_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)''', businesses)

    cur.executemany('''INSERT INTO investment_interests (id,business_id,investor_id,investor_name,amount,message,date,status)
        VALUES (?,?,?,?,?,?,?,?)''', [
        ('ii1','b1','u_inv1','Ahmed Raza',100000,'I like this business idea. I would like to discuss details.','2026-04-20','pending'),
        ('ii2','b2','u_inv2','Sara Khan',250000,'This looks useful for farmers. Please share more details.','2026-04-25','pending')
    ])

    products = [
        ('p1','u_sell1','Hassan Malik','Hand-Stitched Leather Wallet','Leather Goods','Sialkot',2800,'/assets/images/product-leather-wallet.jpg','Premium leather wallet, hand-stitched in Sialkot. Durable and practical for daily use.',25,4.8,34,'2026-03-01'),
        ('p2','u_ent1','Fatima Noor','Blue Ceramic Flower Vase','Home Decor','Multan',3500,'/assets/images/product-multani-blue-pottery-vase.jpg','Hand-painted blue ceramic vase for home decor.',12,4.9,18,'2026-03-05'),
        ('p3','u_sell1','Hassan Malik','Classic Leather Shoes','Footwear','Lahore',4200,'/assets/images/product-peshawari-chappal.jpg','Comfortable classic leather shoes with a clean, polished look.',18,4.7,52,'2026-03-12'),
        ('p4','u_ent1','Fatima Noor','Embroidered Traditional Dress','Clothing','Multan',5200,'/assets/images/product-embroidered-lawn-kurta.jpg','Elegant embroidered traditional dress for festive and family occasions.',30,4.6,21,'2026-03-18'),
        ('p5','u_sell1','Hassan Malik','Sialkot Sports Football','Sports','Sialkot',2600,'/assets/images/product-sialkot-football.jpg','High-quality hand-stitched football from Sialkot.',40,4.9,67,'2026-03-20'),
        ('p6','u_ent1','Fatima Noor','Traditional Woven Jacket','Clothing','Sindh',4500,'/assets/images/product-ajrak-shawl.jpg','Traditional woven jacket with a classic handmade look.',20,4.8,29,'2026-04-01'),
        ('p7','u_sell1','Hassan Malik','Brown Leather Handbag','Bags','Sialkot',5600,'/assets/images/product-leather-handbag.jpg','Stylish leather handbag with enough space for daily essentials.',15,4.7,14,'2026-04-05'),
        ('p8','u_ent1','Fatima Noor','Decorative Table Lamp','Home Decor','Karachi',4800,'/assets/images/product-brass-table-lamp.jpg','Warm decorative table lamp for bedroom or living room.',10,4.5,9,'2026-04-07'),
        ('p9','u_sell1','Hassan Malik','Handmade Ceramic Decor Piece','Home Decor','Chiniot',1900,'/assets/images/product-wooden-serving-tray.jpg','Handmade ceramic decor piece for shelf or table display.',22,4.6,11,'2026-04-09'),
        ('p10','u_ent1','Fatima Noor','Premium Prayer Mat','Home & Lifestyle','Multan',2400,'/assets/images/product-cotton-prayer-mat.jpg','Soft and comfortable prayer mat with a neat design.',35,4.8,25,'2026-04-11'),
        ('p11','u_sell1','Hassan Malik','Classic Wrist Watch','Accessories','Karachi',6500,'/assets/images/product-classic-watch.jpg','Classic wrist watch with a simple and elegant look.',16,4.7,13,'2026-04-13'),
        ('p12','u_ent1','Fatima Noor','Handmade Ceramic Bowl Set','Home Decor','Multan',3200,'/assets/images/product-handmade-bowl.jpg','Set of handmade ceramic bowls, great for serving and decor.',14,4.8,10,'2026-04-15')
    ]
    cur.executemany('''INSERT INTO products (id,seller_id,seller_name,name,category,city,price,image,description,stock,rating,reviews_count,created_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)''', products)

    cur.executemany('''INSERT INTO reviews (id,type,target_id,user_id,user_name,rating,comment,date) VALUES (?,?,?,?,?,?,?,?)''', [
        ('r1','product','p1','u_inv1','Ahmed Raza',5,'Good quality and neat stitching.','2026-04-10'),
        ('r2','product','p2','u_inv2','Sara Khan',5,'Very beautiful and well made.','2026-04-12'),
        ('r3','cook','u_cook1','u_sell1','Hassan Malik',5,'Fresh food and on-time delivery.','2026-04-18'),
        ('r4','skill','s1','u_ent2','Usman Ali',5,'Very professional work and good communication.','2026-04-22')
    ])

    cooks = [
        ('c1','u_cook1','Ayesha Begum',"Ayesha's Lahori Kitchen",'Lahore','Johar Town','Johar Town, Lahore','Home-cooked Lahori meals made fresh daily.','/assets/images/food-chicken-karahi.jpg',4.9,48,'Pickup available from Johar Town (details shared after order confirmation).','Delivery within Johar Town & nearby areas.', json.dumps(['Biryani','Karahi','Homestyle']), now_iso()),
        ('c2','u_cook2','Bilal Hussain',"Bilal's Karachi Bites",'Karachi','Gulshan-e-Iqbal','Gulshan-e-Iqbal, Karachi','Fresh homemade Karachi-style food and BBQ.','/assets/images/food-beef-biryani.jpg',4.7,36,'Pickup available from Gulshan-e-Iqbal (details shared after order).','Delivery in Gulshan, FB Area & nearby.', json.dumps(['BBQ','Biryani','Snacks']), now_iso()),
        ('c3','u_cook3','Sana Malik',"Sana's Home Kitchen",'Islamabad','G-10','G-10, Islamabad','Simple, fresh homemade meals for students and families.','/assets/images/food-daal-chawal.jpg',4.8,12,'Pickup available from G-10 (details shared after order confirmation).','Delivery in G-10 and nearby sectors.', json.dumps(['Homestyle','Breakfast','Snacks']), now_iso()),
        ('c4','u_cook4','Hira Khan',"Hira's Kitchen",'Rawalpindi','Saddar','Saddar, Rawalpindi','Homemade snacks, rolls, and daily meals.','/assets/images/food-crispy-samosa.jpg',4.6,9,'Pickup available from Saddar (details shared after order).','Delivery in Saddar and nearby areas.', json.dumps(['Snacks','Rolls','Homestyle']), now_iso())
    ]
    cur.executemany('''INSERT INTO cooks (id,user_id,name,kitchen_name,city,neighbourhood,area,bio,image,rating,reviews_count,pickup,delivery,specialties,created_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)''', cooks)

    food_items = [
        ('f1','c1','Ayesha Begum',"Ayesha's Lahori Kitchen",'Chicken Biryani (Single)','Rice',450,'/assets/images/food-chicken-biryani.jpg','Aromatic basmati rice with tender chicken, served with raita.','1 person',1,'Johar Town, Lahore',now_iso()),
        ('f2','c1','Ayesha Begum',"Ayesha's Lahori Kitchen",'Chicken Karahi (Half Kg)','Curry',1200,'/assets/images/food-chicken-karahi.jpg','Fresh chicken karahi cooked with tomatoes and spices.','2-3 people',1,'Johar Town, Lahore',now_iso()),
        ('f3','c1','Ayesha Begum',"Ayesha's Lahori Kitchen",'Desi Breakfast Platter','Breakfast',350,'/assets/images/food-aloo-paratha.jpg','Fresh desi breakfast platter served with chutney and yogurt.','1 person',1,'Johar Town, Lahore',now_iso()),
        ('f4','c2','Bilal Hussain',"Bilal's Karachi Bites",'Beef Biryani (Single)','Rice',500,'/assets/images/food-beef-biryani.jpg','Karachi-style beef biryani with rich masala and fragrant rice.','1 person',1,'Gulshan-e-Iqbal, Karachi',now_iso()),
        ('f5','c2','Bilal Hussain',"Bilal's Karachi Bites",'Chicken Seekh Kabab (6 pcs)','BBQ',650,'/assets/images/food-chicken-seekh-kabab.jpg','Juicy chicken seekh kababs served with chutney and salad.','2 people',1,'Gulshan-e-Iqbal, Karachi',now_iso()),
        ('f6','c2','Bilal Hussain',"Bilal's Karachi Bites",'Daal Chawal Platter','Homestyle',300,'/assets/images/food-daal-chawal.jpg','Comforting daal chawal with salad and achar.','1 person',1,'Gulshan-e-Iqbal, Karachi',now_iso()),
        ('f7','c1','Ayesha Begum',"Ayesha's Lahori Kitchen",'Chicken Pulao (Single)','Rice',420,'/assets/images/food-chicken-biryani.jpg','Mild and fragrant chicken pulao, cooked fresh.','1 person',1,'Johar Town, Lahore',now_iso()),
        ('f8','c2','Bilal Hussain',"Bilal's Karachi Bites",'Grilled Chicken Platter','BBQ',950,'/assets/images/food-grilled-chicken-platter.jpg','Grilled chicken platter with naan, salad, and chutney.','2 people',1,'Gulshan-e-Iqbal, Karachi',now_iso()),
        ('f9','c1','Ayesha Begum',"Ayesha's Lahori Kitchen",'Crispy Samosa (6 pcs)','Snacks',280,'/assets/images/food-crispy-samosa.jpg','Fresh crispy samosas with chutney.','2 people',1,'Johar Town, Lahore',now_iso()),
        ('f10','c2','Bilal Hussain',"Bilal's Karachi Bites",'Mango Lassi','Drinks',220,'/assets/images/food-mango-lassi.jpg','Chilled mango lassi made fresh.','1 glass',1,'Gulshan-e-Iqbal, Karachi',now_iso()),
        ('f11','c1','Ayesha Begum',"Ayesha's Lahori Kitchen",'Sweet Dessert Slice','Dessert',300,'/assets/images/food-sweet-dessert.jpg','Fresh sweet dessert slice, perfect after a meal.','1 person',1,'Johar Town, Lahore',now_iso()),
        ('f12','c2','Bilal Hussain',"Bilal's Karachi Bites",'Chicken Chapati Roll','Snacks',350,'/assets/images/food-chapati-roll.jpg','Chicken roll with fresh chutney and salad.','1 person',1,'Gulshan-e-Iqbal, Karachi',now_iso())
    ]
    cur.executemany('''INSERT INTO food_items (id,cook_id,cook_name,kitchen_name,name,category,price,image,description,serves,available,area,created_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)''', food_items)

    cur.execute('''INSERT INTO food_orders (id,food_id,food_name,cook_id,customer_id,customer_name,qty,total,note,fulfilment,area,status,date,created_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)''',
        ('fo1','f1','Chicken Biryani (Single)','c1','u_sell1','Hassan Malik',2,900,'Less spicy please.','Delivery','Johar Town','pending','2026-05-10',now_iso()))

    skills = [
        ('s1','u_skill1','Zainab Tariq','Logo & Brand Identity Design','Graphic Design','Islamabad',5000,'3 days','/assets/images/skill-logo-brand-identity.jpg','Professional logo and basic brand identity for your business.',json.dumps(['2 logo concepts','2 revisions','Final files (PNG, JPG, SVG)','Basic brand colours']),4.9,27,'Top Rated',now_iso()),
        ('s2','u_skill2','Ali Hamza','Responsive Business Website','Web Development','Peshawar',25000,'7 days','/assets/images/skill-responsive-react-website.jpg','Modern mobile-friendly business website for your brand.',json.dumps(['Up to 5 pages','Mobile responsive','Contact form','Basic SEO setup']),4.8,19,'Level 2',now_iso()),
        ('s3','u_skill1','Zainab Tariq','Social Media Post Designs (10 posts)','Digital Marketing','Islamabad',4000,'2 days','/assets/images/skill-social-media-posts.jpg','Attractive social media posts designed for your business.',json.dumps(['10 custom posts','Editable source file','Brand-consistent style','2 revisions']),4.8,41,'Top Rated',now_iso()),
        ('s4','u_skill2','Ali Hamza','Urdu-English Translation','Writing & Translation','Peshawar',1500,'2 days','/assets/images/skill-urdu-english-translation.jpg','Clear Urdu to English and English to Urdu translation with proofreading.',json.dumps(['Up to 1000 words','Proofreading included','Natural tone','1 revision']),4.7,33,'Level 1',now_iso()),
        ('s5','u_skill1','Zainab Tariq','Short Promotional Video Editing','Video Editing','Islamabad',6000,'4 days','/assets/images/skill-video-editing.jpg','Clean and engaging short video editing for products or social media.',json.dumps(['Up to 60 seconds','Captions/subtitles','Royalty-free music','2 revisions']),4.9,15,'Top Rated',now_iso()),
        ('s6','u_skill2','Ali Hamza','WordPress E-commerce Store Setup','Web Development','Peshawar',18000,'6 days','/assets/images/skill-wordpress-ecommerce.jpg','Complete WordPress store setup so you can sell online.',json.dumps(['Store setup','Up to 20 products','Payment info pages','Basic training']),4.6,11,'Level 2',now_iso()),
        ('s7','u_skill2','Ali Hamza','Mobile App UI Design','UI/UX Design','Peshawar',12000,'5 days','/assets/images/skill-mobile-app-ui.jpg','Clean mobile app UI design for Android/iOS app ideas.',json.dumps(['Up to 6 screens','Figma source file','Mobile-first layout','2 revisions']),4.8,9,'Level 2',now_iso()),
        ('s8','u_skill1','Zainab Tariq','Product Photography','Photography','Islamabad',8000,'2 days','/assets/images/skill-photography.jpg','Professional product photos for your online store and social media.',json.dumps(['10 edited photos','Clean background','Web-ready images','Basic retouching']),4.9,12,'Top Rated',now_iso()),
        ('s9','u_skill2','Ali Hamza','SEO & Digital Marketing Setup','Digital Marketing','Peshawar',7000,'4 days','/assets/images/skill-digital-marketing.jpg','Basic SEO and digital marketing setup to help customers find your business.',json.dumps(['SEO basics','Social page setup','Content plan','1 revision']),4.7,8,'Level 2',now_iso()),
        ('s10','u_skill1','Zainab Tariq','Website Content Writing','Writing & Translation','Islamabad',3500,'3 days','/assets/images/skill-content-writing.jpg','Clear website content for your business pages, services, and about section.',json.dumps(['Up to 4 pages','Simple English','Business tone','2 revisions']),4.8,10,'Top Rated',now_iso())
    ]
    cur.executemany('''INSERT INTO skills (id,seller_id,seller_name,title,category,city,price,delivery_time,image,description,includes,rating,reviews_count,level,created_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)''', skills)

    cur.execute('''INSERT INTO skill_requests (id,skill_id,seller_id,buyer_id,buyer_name,title,message,budget,status,date,created_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?)''',
        ('sr1','s1','u_skill1','u_ent2','Usman Ali','Logo & Brand Identity Design','Need a logo for AgriSmart Punjab. Green theme preferred.',5000,'pending','2026-05-05',now_iso()))

    db.commit()
    db.close()

# ---------------------- AUTH ----------------------

@app.post('/api/auth/register')
def register():
    data = request.get_json(force=True) or {}
    name = (data.get('name') or '').strip()
    email = (data.get('email') or '').strip().lower()
    password = data.get('password') or ''
    phone = (data.get('phone') or '').strip()
    city = (data.get('city') or '').strip()
    neighbourhood = (data.get('neighbourhood') or '').strip()
    bio = (data.get('bio') or '').strip()
    roles = data.get('roles') or ['buyer']
    if not isinstance(roles, list) or not roles:
        roles = ['buyer']
    allowed = {'investor','entrepreneur','seller','cook','freelancer','buyer'}
    roles = [r for r in roles if r in allowed] or ['buyer']
    if not name or not email or not password:
        return jsonify({'ok': False, 'error': 'Name, email, and password are required.'}), 400
    if '@' not in email or len(email) > 254 or len(name) > 120:
        return jsonify({'ok': False, 'error': 'Please enter a valid name and email address.'}), 400
    if len(password) < 6:
        return jsonify({'ok': False, 'error': 'Password must be at least 6 characters.'}), 400
    db = get_db()
    exists = db.execute('SELECT id FROM users WHERE email = ?', (email,)).fetchone()
    if exists:
        return jsonify({'ok': False, 'error': 'An account with this email already exists.'}), 409
    user_id = uid('u')
    db.execute('''INSERT INTO users (id,name,email,password_hash,role,roles,city,neighbourhood,bio,phone,created_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?)''',
        (user_id, name, email, generate_password_hash(password), roles[0], json.dumps(roles), city, neighbourhood, bio, phone, now_iso()))
    token = secrets.token_hex(32)
    expires = int(time.time()) + 60*60*24*30
    db.execute('INSERT INTO sessions (token,user_id,created_at,expires_at) VALUES (?,?,?,?)', (token, user_id, int(time.time()), expires))
    db.commit()
    user = db.execute('SELECT * FROM users WHERE id = ?', (user_id,)).fetchone()
    resp = jsonify({'ok': True, 'token': token, 'user': user_public(user)})
    resp.set_cookie('pr_token', token, httponly=True, samesite='Lax', max_age=30*24*3600, secure=request.is_secure)
    return resp

@app.post('/api/auth/login')
def login():
    data = request.get_json(force=True) or {}
    email = (data.get('email') or '').strip().lower()
    password = data.get('password') or ''
    key = (request.remote_addr or '', email)
    now = time.time()
    cnt, start = LOGIN_ATTEMPTS.get(key, (0, now))
    if now - start > 300:
        cnt, start = 0, now
    if cnt >= 12:
        return jsonify({'ok': False, 'error': 'Too many login attempts. Please try again in a few minutes.'}), 429
    db = get_db()
    user = db.execute('SELECT * FROM users WHERE email = ?', (email,)).fetchone()
    if not user or not check_password_hash(user['password_hash'], password):
        LOGIN_ATTEMPTS[key] = (cnt + 1, start)
        return jsonify({'ok': False, 'error': 'Incorrect email or password.'}), 401
    LOGIN_ATTEMPTS.pop(key, None)
    token = secrets.token_hex(32)
    expires = int(time.time()) + 60*60*24*30
    db.execute('INSERT INTO sessions (token,user_id,created_at,expires_at) VALUES (?,?,?,?)', (token, user['id'], int(time.time()), expires))
    db.commit()
    resp = jsonify({'ok': True, 'token': token, 'user': user_public(user)})
    resp.set_cookie('pr_token', token, httponly=True, samesite='Lax', max_age=30*24*3600, secure=request.is_secure)
    return resp

@app.post('/api/auth/logout')
@require_auth
def logout():
    auth = request.headers.get('Authorization', '')
    token = auth[7:].strip() if auth.startswith('Bearer ') else request.cookies.get('pr_token')
    if token:
        db = get_db()
        db.execute('DELETE FROM sessions WHERE token = ?', (token,))
        db.commit()
    resp = jsonify({'ok': True})
    resp.delete_cookie('pr_token', samesite='Lax')
    return resp

@app.get('/api/auth/me')
def me():
    user = get_auth_user()
    if not user:
        return jsonify({'ok': True, 'user': None})
    return jsonify({'ok': True, 'user': user_public(user)})

@app.put('/api/auth/profile')
@require_auth
def update_profile():
    user = request.user
    data = request.get_json(force=True) or {}
    name = (data.get('name') or user['name']).strip()
    phone = (data.get('phone') or '').strip()
    city = (data.get('city') or '').strip()
    neighbourhood = (data.get('neighbourhood') or '').strip()
    bio = (data.get('bio') or '').strip()
    roles = data.get('roles') or parse_json_field(user['roles'], ['buyer'])
    if not isinstance(roles, list) or not roles:
        roles = ['buyer']
    allowed = {'investor','entrepreneur','seller','cook','freelancer','buyer','admin'}
    # non-admin cannot grant admin
    existing_roles = parse_json_field(user['roles'], [])
    is_admin = 'admin' in existing_roles or user['role'] == 'admin'
    roles = [r for r in roles if r in allowed and (r != 'admin' or is_admin)]
    if not roles:
        roles = ['buyer']
    password = data.get('password')
    db = get_db()
    if password:
        if len(password) < 6:
            return jsonify({'ok': False, 'error': 'Password must be at least 6 characters.'}), 400
        db.execute('''UPDATE users SET name=?, phone=?, city=?, neighbourhood=?, bio=?, roles=?, role=?, password_hash=? WHERE id=?''',
            (name, phone, city, neighbourhood, bio, json.dumps(roles), roles[0], generate_password_hash(password), user['id']))
    else:
        db.execute('''UPDATE users SET name=?, phone=?, city=?, neighbourhood=?, bio=?, roles=?, role=? WHERE id=?''',
            (name, phone, city, neighbourhood, bio, json.dumps(roles), roles[0], user['id']))
    db.commit()
    updated = db.execute('SELECT * FROM users WHERE id=?', (user['id'],)).fetchone()
    return jsonify({'ok': True, 'user': user_public(updated)})


# ---------------------- BUSINESSES / INVESTMENT ----------------------

@app.get('/api/businesses')
def list_businesses():
    db = get_db()
    rows = db.execute('SELECT * FROM businesses ORDER BY created_at DESC').fetchall()
    return jsonify({'ok': True, 'items': rows_to_dicts(rows)})

@app.post('/api/businesses')
@require_auth
def create_business():
    user = request.user
    data = request.get_json(force=True) or {}
    name = (data.get('name') or '').strip()
    category = (data.get('category') or '').strip()
    city = (data.get('city') or '').strip()
    image = (data.get('image') or '').strip() or '/assets/images/hero-badshahi-mosque.jpg'
    summary = (data.get('summary') or '').strip()
    description = (data.get('description') or '').strip()
    use_of_funds = (data.get('useOfFunds') or data.get('use_of_funds') or '').strip()
    try:
        goal = int(data.get('goal') or 0)
        min_investment = int(data.get('minInvestment') or data.get('min_investment') or 0)
    except Exception:
        return jsonify({'ok': False, 'error': 'Invalid numeric values.'}), 400
    if not all([name, category, city, summary, description, use_of_funds]) or goal < 10000:
        return jsonify({'ok': False, 'error': 'Please provide all required fields (goal >= 10000).'}), 400
    db = get_db()
    bid = uid('b')
    db.execute('''INSERT INTO businesses (id,owner_id,owner_name,name,category,city,image,summary,description,goal,raised,min_investment,use_of_funds,status,created_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)''',
        (bid, user['id'], user['name'], name, category, city, image, summary, description, goal, 0, min_investment, use_of_funds, 'active', today()))
    # ensure entrepreneur role
    roles = parse_json_field(user['roles'], [])
    if 'entrepreneur' not in roles:
        roles.append('entrepreneur')
        db.execute('UPDATE users SET roles=?, role=? WHERE id=?', (json.dumps(roles), roles[0], user['id']))
    db.commit()
    row = db.execute('SELECT * FROM businesses WHERE id=?', (bid,)).fetchone()
    return jsonify({'ok': True, 'item': row_to_dict(row)})

@app.delete('/api/businesses/<bid>')
@require_auth
def delete_business(bid):
    db = get_db()
    row = db.execute('SELECT * FROM businesses WHERE id=?', (bid,)).fetchone()
    if not row: return jsonify({'ok':False,'error':'Not found'}), 404
    user = request.user
    roles = parse_json_field(user['roles'], [])
    if row['owner_id'] != user['id'] and 'admin' not in roles:
        return jsonify({'ok':False,'error':'Not allowed'}), 403
    db.execute('DELETE FROM businesses WHERE id=?', (bid,))
    db.commit()
    return jsonify({'ok': True})

@app.get('/api/investments/interests')
@require_auth
def list_interests():
    db = get_db()
    user = request.user
    # return interests related to user (as investor or as business owner)
    rows = db.execute('''
        SELECT ii.* , b.name as business_name, b.owner_name as owner_name, b.owner_id as business_owner_id
        FROM investment_interests ii
        JOIN businesses b ON b.id = ii.business_id
        WHERE ii.investor_id = ? OR b.owner_id = ?
        ORDER BY COALESCE(ii.created_at,'') DESC, ii.date DESC
    ''', (user['id'], user['id'])).fetchall()
    items = []
    for r in rows:
        d = row_to_dict(r)
        d['role'] = 'owner' if d['business_owner_id'] == user['id'] else 'investor'
        d['events'] = rows_to_dicts(db.execute('SELECT * FROM interest_events WHERE interest_id=? ORDER BY created_at ASC', (d['id'],)).fetchall())
        if not d['events']:
            d['events'] = [{'id': 'seed', 'interest_id': d['id'], 'status': d.get('status') or 'pending',
                            'note': 'Interest recorded.', 'actor': d.get('investor_name', ''), 'created_at': d.get('created_at') or d.get('date', '')}]
        items.append(d)
    return jsonify({'ok': True, 'items': items})

@app.post('/api/investments/interests')
@require_auth
def create_interest():
    user = request.user
    data = request.get_json(force=True) or {}
    business_id = data.get('businessId') or data.get('business_id')
    amount = parse_int(data.get('amount'), default=None, min_value=1000, max_value=1000000000)
    message = (data.get('message') or '').strip()[:2000]
    if not business_id or amount is None or not message:
        return jsonify({'ok': False, 'error': 'Business, valid amount (minimum PKR 1,000), and message are required.'}), 400
    db = get_db()
    b = db.execute('SELECT * FROM businesses WHERE id=?', (business_id,)).fetchone()
    if not b: return jsonify({'ok':False,'error':'Business not found.'}), 404
    if b['owner_id'] == user['id']:
        return jsonify({'ok':False,'error':'You cannot express interest in your own business.'}), 400
    iid = uid('ii')
    db.execute('''INSERT INTO investment_interests (id,business_id,investor_id,investor_name,amount,message,date,status,created_at)
        VALUES (?,?,?,?,?,?,?,?,?)''', (iid, business_id, user['id'], user['name'], amount, message, today(), 'pending', now_iso()))
    db.execute('INSERT INTO interest_events (id,interest_id,status,note,actor,created_at) VALUES (?,?,?,?,?,?)',
               (uid('ie'), iid, 'pending', 'Your interest was sent to the business owner.', user['name'], now_iso()))
    roles = parse_json_field(user['roles'], [])
    if 'investor' not in roles:
        roles.append('investor')
        db.execute('UPDATE users SET roles=?, role=? WHERE id=?', (json.dumps(roles), roles[0], user['id']))
    db.commit()
    row = dict(db.execute('SELECT * FROM investment_interests WHERE id=?', (iid,)).fetchone())
    row['businessName'] = b['name']
    row['ownerName'] = b['owner_name']
    row['events'] = rows_to_dicts(db.execute('SELECT * FROM interest_events WHERE interest_id=? ORDER BY created_at ASC', (iid,)).fetchall())
    return jsonify({'ok': True, 'item': row})

INTEREST_STATUSES = ['pending', 'reviewing', 'accepted', 'declined', 'withdrawn']
INTEREST_NOTES = {
    'pending': 'Interest recorded and shared with the business owner.',
    'reviewing': 'Business owner is reviewing your proposal.',
    'accepted': 'Interest accepted by the business owner. Discuss terms directly to move forward.',
    'declined': 'Business owner declined this interest.',
    'withdrawn': 'Investor withdrew this interest.',
}

@app.put('/api/investments/interests/<iid>/status')
@require_auth
def update_interest_status(iid):
    db = get_db()
    user = request.user
    is_admin = 'admin' in parse_json_field(user['roles'], []) or user['role'] == 'admin'
    row = db.execute('''SELECT ii.*, b.owner_id as business_owner_id, b.name as business_name, b.raised as business_raised
        FROM investment_interests ii JOIN businesses b ON b.id = ii.business_id WHERE ii.id=?''', (iid,)).fetchone()
    if not row:
        return jsonify({'ok': False, 'error': 'Investment interest not found.'}), 404
    is_owner = row['business_owner_id'] == user['id']
    is_investor = row['investor_id'] == user['id']
    if not (is_owner or is_investor or is_admin):
        return jsonify({'ok': False, 'error': 'Not authorized.'}), 403
    data = request.get_json(force=True) or {}
    status = (data.get('status') or '').strip().lower()
    if status not in INTEREST_STATUSES:
        return jsonify({'ok': False, 'error': 'Invalid status.'}), 400
    current = row['status'] or 'pending'
    if current in ('accepted', 'declined', 'withdrawn'):
        return jsonify({'ok': False, 'error': 'This interest is already closed.'}), 400
    if status == 'withdrawn':
        if not (is_investor and current in ('pending', 'reviewing')) and not is_admin:
            return jsonify({'ok': False, 'error': 'Only the investor can withdraw a pending interest.'}), 403
    elif status in ('reviewing', 'accepted', 'declined'):
        if not (is_owner or is_admin):
            return jsonify({'ok': False, 'error': 'Only the business owner can update this interest.'}), 403
    elif not is_admin:
        return jsonify({'ok': False, 'error': 'Not authorized for this status.'}), 403
    note = (data.get('note') or '').strip()[:300] or INTEREST_NOTES.get(status, '')
    db.execute('UPDATE investment_interests SET status=? WHERE id=?', (status, iid))
    if status == 'accepted' and current != 'accepted':
        db.execute('UPDATE businesses SET raised = raised + ? WHERE id=?', (row['amount'], row['business_id']))
    db.execute('INSERT INTO interest_events (id,interest_id,status,note,actor,created_at) VALUES (?,?,?,?,?,?)',
               (uid('ie'), iid, status, note, user['name'], now_iso()))
    db.commit()
    updated = dict(db.execute('SELECT * FROM investment_interests WHERE id=?', (iid,)).fetchone())
    updated['events'] = rows_to_dicts(db.execute('SELECT * FROM interest_events WHERE interest_id=? ORDER BY created_at ASC', (iid,)).fetchall())
    updated['businessName'] = row['business_name']
    updated['role'] = 'owner' if is_owner and not is_investor else 'investor'
    return jsonify({'ok': True, 'item': updated})

# ---------------------- PRODUCTS / CART / ORDERS ----------------------

@app.get('/api/products')
def list_products():
    db = get_db()
    rows = db.execute('SELECT * FROM products ORDER BY created_at DESC').fetchall()
    return jsonify({'ok': True, 'items': rows_to_dicts(rows)})

@app.post('/api/products')
@require_auth
def create_product():
    user = request.user
    data = request.get_json(force=True) or {}
    name = (data.get('name') or '').strip()
    category = (data.get('category') or '').strip()
    city = (data.get('city') or '').strip()
    description = (data.get('description') or '').strip()
    image = (data.get('image') or '').strip() or '/assets/images/product-leather-wallet.jpg'
    try:
        price = int(data.get('price') or 0)
        stock = int(data.get('stock') or 0)
    except Exception:
        return jsonify({'ok': False, 'error': 'Invalid price/stock.'}), 400
    if not all([name, category, city, description]) or price <= 0 or stock < 0:
        return jsonify({'ok': False, 'error': 'Missing required fields.'}), 400
    db = get_db()
    pid = uid('p')
    db.execute('''INSERT INTO products (id,seller_id,seller_name,name,category,city,price,image,description,stock,rating,reviews_count,created_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)''', (pid, user['id'], user['name'], name, category, city, price, image, description, stock, 0, 0, today()))
    roles = parse_json_field(user['roles'], [])
    if 'seller' not in roles:
        roles.append('seller')
        db.execute('UPDATE users SET roles=?, role=? WHERE id=?', (json.dumps(roles), roles[0], user['id']))
    db.commit()
    row = db.execute('SELECT * FROM products WHERE id=?', (pid,)).fetchone()
    return jsonify({'ok': True, 'item': row_to_dict(row)})

@app.delete('/api/products/<pid>')
@require_auth
def delete_product(pid):
    db = get_db()
    row = db.execute('SELECT * FROM products WHERE id=?', (pid,)).fetchone()
    if not row: return jsonify({'ok':False,'error':'Not found'}), 404
    user = request.user
    roles = parse_json_field(user['roles'], [])
    if row['seller_id'] != user['id'] and 'admin' not in roles:
        return jsonify({'ok':False,'error':'Not allowed'}), 403
    db.execute('DELETE FROM products WHERE id=?', (pid,))
    db.commit()
    return jsonify({'ok': True})

@app.get('/api/cart')
@require_auth
def get_cart():
    db = get_db()
    rows = db.execute('''
        SELECT c.id as cart_id, c.qty, p.* FROM cart_items c
        JOIN products p ON p.id = c.product_id
        WHERE c.user_id = ?
        ORDER BY c.id DESC
    ''', (request.user['id'],)).fetchall()
    items = []
    for r in rows:
        d = row_to_dict(r)
        items.append({
            'cartId': d['cart_id'],
            'productId': d['id'],
            'qty': d['qty'],
            'lineTotal': d['qty'] * d['price'],
            'product': {
                'id': d['id'], 'sellerId': d['seller_id'], 'sellerName': d['seller_name'], 'name': d['name'],
                'category': d['category'], 'city': d['city'], 'price': d['price'], 'image': d['image'],
                'description': d['description'], 'stock': d['stock'], 'rating': d['rating'], 'reviewsCount': d['reviews_count']
            }
        })
    return jsonify({'ok': True, 'items': items})

@app.post('/api/cart')
@require_auth
def add_cart():
    user = request.user
    data = request.get_json(force=True) or {}
    product_id = data.get('productId') or data.get('product_id')
    qty = int(data.get('qty') or 1)
    if not product_id or qty < 1:
        return jsonify({'ok':False,'error':'Invalid cart item.'}), 400
    db = get_db()
    p = db.execute('SELECT id, stock FROM products WHERE id=?', (product_id,)).fetchone()
    if not p: return jsonify({'ok':False,'error':'Product not found.'}), 404
    existing = db.execute('SELECT id, qty FROM cart_items WHERE user_id=? AND product_id=?', (user['id'], product_id)).fetchone()
    if existing:
        new_qty = existing['qty'] + qty
        db.execute('UPDATE cart_items SET qty=? WHERE id=?', (new_qty, existing['id']))
    else:
        db.execute('INSERT INTO cart_items (id,user_id,product_id,qty) VALUES (?,?,?,?)', (uid('ci'), user['id'], product_id, qty))
    db.commit()
    return jsonify({'ok': True})

@app.put('/api/cart/<product_id>')
@require_auth
def set_cart_qty(product_id):
    user = request.user
    data = request.get_json(force=True) or {}
    qty = int(data.get('qty') or 0)
    db = get_db()
    existing = db.execute('SELECT id FROM cart_items WHERE user_id=? AND product_id=?', (user['id'], product_id)).fetchone()
    if not existing:
        return jsonify({'ok': True})
    if qty <= 0:
        db.execute('DELETE FROM cart_items WHERE id=?', (existing['id'],))
    else:
        db.execute('UPDATE cart_items SET qty=? WHERE id=?', (qty, existing['id']))
    db.commit()
    return jsonify({'ok': True})

@app.delete('/api/cart')
@require_auth
def clear_cart():
    db = get_db()
    db.execute('DELETE FROM cart_items WHERE user_id=?', (request.user['id'],))
    db.commit()
    return jsonify({'ok': True})

@app.post('/api/orders')
@require_auth
def create_order():
    user = request.user
    data = request.get_json(force=True) or {}
    name = (data.get('customerName') or data.get('name') or '').strip()
    phone = (data.get('phone') or '').strip()
    address = (data.get('address') or '').strip()
    note = (data.get('note') or '').strip()
    payment_method = (data.get('paymentMethod') or 'Cash on Delivery').strip()
    if payment_method not in ['Cash on Delivery', 'Bank Transfer']:
        payment_method = 'Cash on Delivery'
    if not name or not phone or not address:
        return jsonify({'ok': False, 'error': 'Name, phone, and address are required.'}), 400
    db = get_db()
    cart_rows = db.execute('''
        SELECT c.product_id, c.qty, p.name, p.price, p.seller_id, p.seller_name, p.image, p.stock
        FROM cart_items c JOIN products p ON p.id = c.product_id
        WHERE c.user_id = ?
    ''', (user['id'],)).fetchall()
    if not cart_rows:
        return jsonify({'ok': False, 'error': 'Your cart is empty.'}), 400
    total = sum(r['price'] * r['qty'] for r in cart_rows)
    oid = uid('ord')
    try:
        db.execute('''INSERT INTO orders (id,user_id,customer_name,phone,address,note,total,status,payment_method,payment_status,date,created_at)
            VALUES (?,?,?,?,?,?,?,?,?,?,?,?)''', (oid, user['id'], name, phone, address, note, total, 'placed', payment_method, 'pending', today(), now_iso()))
        for r in cart_rows:
            cur = db.execute('UPDATE products SET stock = stock - ? WHERE id=? AND stock >= ?', (r['qty'], r['product_id'], r['qty']))
            if cur.rowcount != 1:
                db.rollback()
                return jsonify({'ok': False, 'error': f"Not enough stock for {r['name']}. Please refresh and try again."}), 400
            db.execute('''INSERT INTO order_items (id,order_id,product_id,name,price,qty,seller_id,seller_name,image)
                VALUES (?,?,?,?,?,?,?,?,?)''', (uid('oi'), oid, r['product_id'], r['name'], r['price'], r['qty'], r['seller_id'], r['seller_name'], r['image']))
        db.execute('DELETE FROM cart_items WHERE user_id=?', (user['id'],))
        db.execute('INSERT INTO order_events (id,order_id,status,note,actor,created_at) VALUES (?,?,?,?,?,?)',
                   (uid('oe'), oid, 'placed', 'Order placed and shared with the seller(s).', user['name'], now_iso()))
        db.commit()
    except Exception:
        db.rollback()
        return jsonify({'ok': False, 'error': 'Could not place order. Please try again.'}), 500
    order = row_to_dict(db.execute('SELECT * FROM orders WHERE id=?', (oid,)).fetchone())
    items = rows_to_dicts(db.execute('SELECT * FROM order_items WHERE order_id=?', (oid,)).fetchall())
    events = rows_to_dicts(db.execute('SELECT * FROM order_events WHERE order_id=? ORDER BY created_at ASC', (oid,)).fetchall())
    return jsonify({'ok': True, 'orderId': oid, 'total': total, 'order': order, 'items': items, 'events': events})

@app.get('/api/orders/my')
@require_auth
def my_orders():
    db = get_db()
    orders = db.execute('SELECT * FROM orders WHERE user_id=? ORDER BY created_at DESC', (request.user['id'],)).fetchall()
    result = []
    for o in orders:
        od = row_to_dict(o)
        items = db.execute('SELECT * FROM order_items WHERE order_id=?', (o['id'],)).fetchall()
        od['items'] = rows_to_dicts(items)
        # normalize keys for frontend
        od['customerName'] = od.pop('customer_name')
        od['paymentMethod'] = od.pop('payment_method')
        od['paymentStatus'] = od.pop('payment_status')
        od['userId'] = od.pop('user_id')
        for it in od['items']:
            it['productId'] = it.pop('product_id')
            it['sellerId'] = it.pop('seller_id')
            it['sellerName'] = it.pop('seller_name')
            it['orderId'] = it.pop('order_id')
        result.append(od)
    return jsonify({'ok': True, 'items': result})

ORDER_STATUSES = ['placed', 'confirmed', 'packed', 'dispatched', 'delivered', 'cancelled']
ORDER_NOTES = {
    'placed': 'Order placed and shared with the seller(s).',
    'confirmed': 'Seller confirmed your order.',
    'packed': 'Order packed and ready for handover.',
    'dispatched': 'Order dispatched for delivery / pickup.',
    'delivered': 'Order marked delivered. Thank you for supporting Pakistani makers.',
    'cancelled': 'Order cancelled.',
}

def order_access(db, oid, user):
    o = db.execute('SELECT * FROM orders WHERE id=?', (oid,)).fetchone()
    if not o:
        return None, 'buyer', False, 'Order not found.'
    is_admin = 'admin' in parse_json_field(user['roles'], []) or user['role'] == 'admin'
    is_buyer = o['user_id'] == user['id']
    seller_items = db.execute('SELECT id FROM order_items WHERE order_id=? AND seller_id=?', (oid, user['id'])).fetchall()
    is_seller = bool(seller_items)
    if not (is_admin or is_buyer or is_seller):
        return None, 'buyer', False, 'Not authorized to view this order.'
    role = 'admin' if is_admin and not is_buyer and not is_seller else ('seller' if is_seller and not is_buyer else 'buyer')
    return o, role, is_admin, None

def order_payload(db, o, role):
    od = row_to_dict(o)
    od['customerName'] = od.pop('customer_name')
    od['paymentMethod'] = od.pop('payment_method')
    od['paymentStatus'] = od.pop('payment_status')
    od['userId'] = od.pop('user_id')
    od['role'] = role
    od['items'] = rows_to_dicts(db.execute('SELECT * FROM order_items WHERE order_id=?', (o['id'],)).fetchall())
    for it in od['items']:
        it['productId'] = it.pop('product_id')
        it['sellerId'] = it.pop('seller_id')
        it['sellerName'] = it.pop('seller_name')
        it['orderId'] = it.pop('order_id')
    od['events'] = rows_to_dicts(db.execute('SELECT * FROM order_events WHERE order_id=? ORDER BY created_at ASC', (o['id'],)).fetchall())
    return od

@app.get('/api/orders/tracking')
@require_auth
def orders_tracking():
    # All marketplace orders belonging to the user as buyer OR seller, with status timeline.
    db = get_db()
    uid_ = request.user['id']
    is_admin = 'admin' in parse_json_field(request.user['roles'], []) or request.user['role'] == 'admin'
    if is_admin:
        rows = db.execute('SELECT * FROM orders ORDER BY created_at DESC').fetchall()
    else:
        rows = db.execute('''SELECT DISTINCT o.* FROM orders o
            LEFT JOIN order_items oi ON oi.order_id = o.id
            WHERE o.user_id = ? OR oi.seller_id = ?
            ORDER BY o.created_at DESC''', (uid_, uid_)).fetchall()
    out = []
    for o in rows:
        role = 'seller' if o['user_id'] != uid_ else 'buyer'
        if is_admin and o['user_id'] != uid_:
            role = 'admin'
        out.append(order_payload(db, o, role))
    return jsonify({'ok': True, 'items': out})

@app.get('/api/orders/<oid>')
@require_auth
def order_detail(oid):
    db = get_db()
    o, role, is_admin, err = order_access(db, oid, request.user)
    if err:
        return jsonify({'ok': False, 'error': err}), (404 if 'not found' in err.lower() else 403)
    return jsonify({'ok': True, 'order': order_payload(db, o, role)})

@app.put('/api/orders/<oid>/status')
@require_auth
def update_order_status(oid):
    db = get_db()
    o, role, is_admin, err = order_access(db, oid, request.user)
    if err:
        return jsonify({'ok': False, 'error': err}), (404 if 'not found' in err.lower() else 403)
    data = request.get_json(force=True) or {}
    status = (data.get('status') or '').strip().lower()
    if status not in ORDER_STATUSES:
        return jsonify({'ok': False, 'error': 'Invalid order status.'}), 400
    current = o['status'] or 'placed'
    if current == 'cancelled' or current == 'delivered':
        return jsonify({'ok': False, 'error': 'This order is already closed.'}), 400
    is_buyer = o['user_id'] == request.user['id']
    if status == 'cancelled':
        if not (is_buyer and current == 'placed') and not is_admin:
            return jsonify({'ok': False, 'error': 'Only the buyer can cancel a newly placed order.'}), 403
    elif is_admin:
        pass
    elif role == 'seller':
        allowed_next = {'placed': 'confirmed', 'confirmed': 'packed', 'packed': 'dispatched', 'dispatched': 'delivered'}
        if allowed_next.get(current) != status:
            return jsonify({'ok': False, 'error': 'Status must move forward one step at a time.'}), 400
    else:
        return jsonify({'ok': False, 'error': 'Only the seller can update fulfilment status.'}), 403
    note = (data.get('note') or '').strip()[:300] or ORDER_NOTES.get(status, '')
    payment_status = 'paid' if status == 'delivered' and (o['payment_method'] or '').lower() == 'cash on delivery' else o['payment_status']
    db.execute('UPDATE orders SET status=?, payment_status=? WHERE id=?', (status, payment_status, oid))
    db.execute('INSERT INTO order_events (id,order_id,status,note,actor,created_at) VALUES (?,?,?,?,?,?)',
               (uid('oe'), oid, status, note, request.user['name'], now_iso()))
    db.commit()
    updated = db.execute('SELECT * FROM orders WHERE id=?', (oid,)).fetchone()
    return jsonify({'ok': True, 'order': order_payload(db, updated, role)})

# ---------------------- REVIEWS ----------------------

@app.get('/api/reviews')
def list_reviews():
    rtype = request.args.get('type')
    target_id = request.args.get('targetId') or request.args.get('target_id')
    db = get_db()
    q = 'SELECT * FROM reviews WHERE 1=1'
    params = []
    if rtype:
        q += ' AND type=?'; params.append(rtype)
    if target_id:
        q += ' AND target_id=?'; params.append(target_id)
    q += ' ORDER BY date DESC'
    rows = db.execute(q, params).fetchall()
    items = []
    for r in rows:
        d = row_to_dict(r)
        d['targetId'] = d.pop('target_id')
        d['userId'] = d.pop('user_id')
        d['userName'] = d.pop('user_name')
        items.append(d)
    return jsonify({'ok': True, 'items': items})

@app.post('/api/reviews')
@require_auth
def create_review():
    user = request.user
    data = request.get_json(force=True) or {}
    rtype = (data.get('type') or '').strip()
    target_id = (data.get('targetId') or data.get('target_id') or '').strip()
    rating = int(data.get('rating') or 0)
    comment = (data.get('comment') or '').strip()
    if rtype not in ('product','cook','skill') or not target_id or rating < 1 or rating > 5 or not comment:
        return jsonify({'ok': False, 'error': 'Invalid review.'}), 400
    db = get_db()
    rid = uid('r')
    db.execute('''INSERT INTO reviews (id,type,target_id,user_id,user_name,rating,comment,date)
        VALUES (?,?,?,?,?,?,?,?)''', (rid, rtype, target_id, user['id'], user['name'], rating, comment, today()))
    # update aggregate for products
    if rtype == 'product':
        agg = db.execute('SELECT AVG(rating) as avg_r, COUNT(*) as c FROM reviews WHERE type="product" AND target_id=?', (target_id,)).fetchone()
        if agg:
            db.execute('UPDATE products SET rating=?, reviews_count=? WHERE id=?', (round(agg['avg_r'],2), agg['c'], target_id))
    db.commit()
    row = db.execute('SELECT * FROM reviews WHERE id=?', (rid,)).fetchone()
    d = row_to_dict(row)
    d['targetId'] = d.pop('target_id'); d['userId'] = d.pop('user_id'); d['userName'] = d.pop('user_name')
    return jsonify({'ok': True, 'item': d})


# ---------------------- KITCHEN ----------------------

@app.get('/api/cooks')
def list_cooks():
    db = get_db()
    rows = db.execute('SELECT * FROM cooks ORDER BY created_at DESC').fetchall()
    items = []
    for r in rows:
        d = row_to_dict(r)
        d['userId'] = d.pop('user_id')
        d['kitchenName'] = d.pop('kitchen_name')
        d['reviewsCount'] = d.pop('reviews_count')
        d['specialties'] = parse_json_field(d.get('specialties'), [])
        items.append(d)
    return jsonify({'ok': True, 'items': items})

@app.post('/api/cooks')
@require_auth
def create_cook():
    user = request.user
    data = request.get_json(force=True) or {}
    db = get_db()
    existing = db.execute('SELECT id FROM cooks WHERE user_id=?', (user['id'],)).fetchone()
    if existing:
        return jsonify({'ok': False, 'error': 'You already have a kitchen registered.'}), 409
    kitchen_name = (data.get('kitchenName') or data.get('kitchen_name') or '').strip()
    city = (data.get('city') or '').strip()
    neighbourhood = (data.get('neighbourhood') or '').strip()
    bio = (data.get('bio') or '').strip()
    pickup = (data.get('pickup') or '').strip()
    delivery = (data.get('delivery') or 'Contact cook for delivery options.').strip()
    image = (data.get('image') or '').strip() or '/assets/images/food-chicken-karahi.jpg'
    specialties = data.get('specialties') or ['Homestyle']
    if not isinstance(specialties, list): specialties = ['Homestyle']
    if not all([kitchen_name, city, neighbourhood, bio, pickup]):
        return jsonify({'ok': False, 'error': 'Missing required fields.'}), 400
    cid = uid('c')
    area = f"{neighbourhood}, {city}"
    db.execute('''INSERT INTO cooks (id,user_id,name,kitchen_name,city,neighbourhood,area,bio,image,rating,reviews_count,pickup,delivery,specialties,created_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)''',
        (cid, user['id'], user['name'], kitchen_name, city, neighbourhood, area, bio, image, 5, 0, pickup, delivery, json.dumps(specialties), now_iso()))
    roles = parse_json_field(user['roles'], [])
    if 'cook' not in roles:
        roles.append('cook')
        db.execute('UPDATE users SET roles=?, role=? WHERE id=?', (json.dumps(roles), roles[0], user['id']))
    db.commit()
    row = db.execute('SELECT * FROM cooks WHERE id=?', (cid,)).fetchone()
    d = row_to_dict(row)
    d['userId']=d.pop('user_id'); d['kitchenName']=d.pop('kitchen_name'); d['reviewsCount']=d.pop('reviews_count'); d['specialties']=parse_json_field(d.get('specialties'),[])
    return jsonify({'ok': True, 'item': d})

@app.get('/api/food-items')
def list_food():
    db = get_db()
    rows = db.execute('SELECT * FROM food_items ORDER BY created_at DESC').fetchall()
    items = []
    for r in rows:
        d = row_to_dict(r)
        d['cookId']=d.pop('cook_id'); d['cookName']=d.pop('cook_name'); d['kitchenName']=d.pop('kitchen_name')
        d['available'] = bool(d['available'])
        items.append(d)
    return jsonify({'ok': True, 'items': items})

@app.post('/api/food-items')
@require_auth
def create_food():
    user = request.user
    data = request.get_json(force=True) or {}
    db = get_db()
    cook = db.execute('SELECT * FROM cooks WHERE user_id=?', (user['id'],)).fetchone()
    if not cook:
        return jsonify({'ok': False, 'error': 'Register your kitchen first.'}), 400
    name = (data.get('name') or '').strip()
    category = (data.get('category') or '').strip()
    description = (data.get('description') or '').strip()
    serves = (data.get('serves') or '').strip()
    image = (data.get('image') or '').strip() or '/assets/images/food-chicken-biryani.jpg'
    available = 1 if data.get('available', True) else 0
    try:
        price = int(data.get('price') or 0)
    except Exception:
        return jsonify({'ok': False, 'error': 'Invalid price.'}), 400
    if not name or not category or not description or price <= 0:
        return jsonify({'ok': False, 'error': 'Missing required fields.'}), 400
    fid = uid('f')
    db.execute('''INSERT INTO food_items (id,cook_id,cook_name,kitchen_name,name,category,price,image,description,serves,available,area,created_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)''',
        (fid, cook['id'], user['name'], cook['kitchen_name'], name, category, price, image, description, serves, available, cook['area'], now_iso()))
    db.commit()
    row = db.execute('SELECT * FROM food_items WHERE id=?', (fid,)).fetchone()
    d = row_to_dict(row); d['cookId']=d.pop('cook_id'); d['cookName']=d.pop('cook_name'); d['kitchenName']=d.pop('kitchen_name'); d['available']=bool(d['available'])
    return jsonify({'ok': True, 'item': d})

@app.put('/api/food-items/<fid>')
@require_auth
def update_food(fid):
    user = request.user
    data = request.get_json(force=True) or {}
    db = get_db()
    row = db.execute('SELECT f.*, c.user_id as owner_user_id FROM food_items f JOIN cooks c ON c.id=f.cook_id WHERE f.id=?', (fid,)).fetchone()
    if not row: return jsonify({'ok':False,'error':'Not found'}), 404
    roles = parse_json_field(user['roles'], [])
    if row['owner_user_id'] != user['id'] and 'admin' not in roles:
        return jsonify({'ok':False,'error':'Not allowed'}), 403
    if 'available' in data:
        db.execute('UPDATE food_items SET available=? WHERE id=?', (1 if data['available'] else 0, fid))
        db.commit()
    return jsonify({'ok': True})

@app.delete('/api/food-items/<fid>')
@require_auth
def delete_food(fid):
    user = request.user
    db = get_db()
    row = db.execute('SELECT f.*, c.user_id as owner_user_id FROM food_items f JOIN cooks c ON c.id=f.cook_id WHERE f.id=?', (fid,)).fetchone()
    if not row: return jsonify({'ok':False,'error':'Not found'}), 404
    roles = parse_json_field(user['roles'], [])
    if row['owner_user_id'] != user['id'] and 'admin' not in roles:
        return jsonify({'ok':False,'error':'Not allowed'}), 403
    db.execute('DELETE FROM food_items WHERE id=?', (fid,))
    db.commit()
    return jsonify({'ok': True})

@app.post('/api/food-orders')
@require_auth
def create_food_order():
    user = request.user
    data = request.get_json(force=True) or {}
    food_id = data.get('foodId') or data.get('food_id')
    qty = parse_int(data.get('qty'), default=1, min_value=1, max_value=99)
    note = (data.get('note') or '').strip()
    fulfilment = (data.get('fulfilment') or 'Pickup').strip()
    if qty is None:
        return jsonify({'ok': False, 'error': 'A valid quantity is required.'}), 400
    if fulfilment not in ('Pickup','Delivery'): fulfilment = 'Pickup'
    db = get_db()
    f = db.execute('SELECT * FROM food_items WHERE id=?', (food_id,)).fetchone()
    if not f: return jsonify({'ok':False,'error':'Dish not found.'}), 404
    if not f['available']: return jsonify({'ok':False,'error':'This dish is not available.'}), 400

    foid = uid('fo')
    total = qty * f['price']
    db.execute('''INSERT INTO food_orders (id,food_id,food_name,cook_id,customer_id,customer_name,qty,total,note,fulfilment,area,status,date,created_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)''',
        (foid, f['id'], f['name'], f['cook_id'], user['id'], user['name'], qty, total, note, fulfilment, f['area'], 'pending', today(), now_iso()))
    db.commit()
    return jsonify({'ok': True, 'orderId': foid})

@app.get('/api/food-orders/my')
@require_auth
def my_food_orders():
    db = get_db()
    user = request.user
    # orders placed by me OR received by my kitchen
    cook = db.execute('SELECT id FROM cooks WHERE user_id=?', (user['id'],)).fetchone()
    cook_id = cook['id'] if cook else ''
    rows = db.execute('''SELECT * FROM food_orders WHERE customer_id=? OR cook_id=? ORDER BY created_at DESC''', (user['id'], cook_id)).fetchall()
    items = []
    for r in rows:
        d = row_to_dict(r)
        for k in ['food_id','food_name','cook_id','customer_id','customer_name']:
            pass
        items.append({
            'id': d['id'], 'foodId': d['food_id'], 'foodName': d['food_name'], 'cookId': d['cook_id'],
            'customerId': d['customer_id'], 'customerName': d['customer_name'], 'qty': d['qty'], 'total': d['total'],
            'note': d['note'], 'fulfilment': d['fulfilment'], 'area': d['area'], 'status': d['status'], 'date': d['date']
        })
    return jsonify({'ok': True, 'items': items})

@app.put('/api/food-orders/<oid>')
@require_auth
def update_food_order(oid):
    user = request.user
    data = request.get_json(force=True) or {}
    db = get_db()
    row = db.execute('''SELECT fo.*, c.user_id as cook_owner FROM food_orders fo JOIN cooks c ON c.id=fo.cook_id WHERE fo.id=?''', (oid,)).fetchone()
    if not row: return jsonify({'ok':False,'error':'Not found'}), 404
    if row['cook_owner'] != user['id'] and 'admin' not in parse_json_field(user['roles'], []):
        return jsonify({'ok':False,'error':'Not allowed'}), 403
    status = data.get('status')
    if status in ('pending','completed','cancelled'):
        db.execute('UPDATE food_orders SET status=? WHERE id=?', (status, oid))
        db.commit()
    return jsonify({'ok': True})

# ---------------------- SKILLS ----------------------

@app.get('/api/skills')
def list_skills():
    db = get_db()
    rows = db.execute('SELECT * FROM skills ORDER BY created_at DESC').fetchall()
    items = []
    for r in rows:
        d = row_to_dict(r)
        d['sellerId']=d.pop('seller_id'); d['sellerName']=d.pop('seller_name'); d['deliveryTime']=d.pop('delivery_time')
        d['reviewsCount']=d.pop('reviews_count'); d['includes']=parse_json_field(d.get('includes'), [])
        items.append(d)
    return jsonify({'ok': True, 'items': items})

@app.post('/api/skills')
@require_auth
def create_skill():
    user = request.user
    data = request.get_json(force=True) or {}
    title = (data.get('title') or '').strip()
    category = (data.get('category') or '').strip()
    city = (data.get('city') or '').strip()
    delivery_time = (data.get('deliveryTime') or data.get('delivery_time') or '').strip()
    description = (data.get('description') or '').strip()
    image = (data.get('image') or '').strip() or '/assets/images/skill-responsive-react-website.jpg'
    includes = data.get('includes') or []
    if isinstance(includes, str):
        includes = [x.strip() for x in includes.split('\n') if x.strip()]
    try:
        price = int(data.get('price') or 0)
    except Exception:
        return jsonify({'ok': False, 'error': 'Invalid price.'}), 400
    if not all([title, category, city, delivery_time, description]) or price <= 0 or not includes:
        return jsonify({'ok': False, 'error': 'Missing required fields.'}), 400
    db = get_db()
    sid = uid('s')
    db.execute('''INSERT INTO skills (id,seller_id,seller_name,title,category,city,price,delivery_time,image,description,includes,rating,reviews_count,level,created_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)''',
        (sid, user['id'], user['name'], title, category, city, price, delivery_time, image, description, json.dumps(includes), 5, 0, 'New', now_iso()))
    roles = parse_json_field(user['roles'], [])
    if 'freelancer' not in roles:
        roles.append('freelancer')
        db.execute('UPDATE users SET roles=?, role=? WHERE id=?', (json.dumps(roles), roles[0], user['id']))
    db.commit()
    row = db.execute('SELECT * FROM skills WHERE id=?', (sid,)).fetchone()
    d=row_to_dict(row); d['sellerId']=d.pop('seller_id'); d['sellerName']=d.pop('seller_name'); d['deliveryTime']=d.pop('delivery_time'); d['reviewsCount']=d.pop('reviews_count'); d['includes']=parse_json_field(d.get('includes'),[])
    return jsonify({'ok': True, 'item': d})

@app.delete('/api/skills/<sid>')
@require_auth
def delete_skill(sid):
    user = request.user
    db = get_db()
    row = db.execute('SELECT * FROM skills WHERE id=?', (sid,)).fetchone()
    if not row: return jsonify({'ok':False,'error':'Not found'}), 404
    roles = parse_json_field(user['roles'], [])
    if row['seller_id'] != user['id'] and 'admin' not in roles:
        return jsonify({'ok':False,'error':'Not allowed'}), 403
    db.execute('DELETE FROM skills WHERE id=?', (sid,))
    db.commit()
    return jsonify({'ok': True})

@app.post('/api/skill-requests')
@require_auth
def create_skill_request():
    user = request.user
    data = request.get_json(force=True) or {}
    skill_id = data.get('skillId') or data.get('skill_id')
    message = (data.get('message') or '').strip()
    try:
        budget = int(data.get('budget') or 0)
    except Exception:
        budget = 0
    if not skill_id or not message or budget <= 0:
        return jsonify({'ok': False, 'error': 'Missing required fields.'}), 400
    db = get_db()
    s = db.execute('SELECT * FROM skills WHERE id=?', (skill_id,)).fetchone()
    if not s: return jsonify({'ok':False,'error':'Service not found.'}), 404
    if s['seller_id'] == user['id']:
        return jsonify({'ok':False,'error':'You cannot request your own service.'}), 400
    srid = uid('sr')
    db.execute('''INSERT INTO skill_requests (id,skill_id,seller_id,buyer_id,buyer_name,title,message,budget,status,date,created_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?)''',
        (srid, s['id'], s['seller_id'], user['id'], user['name'], s['title'], message, budget, 'pending', today(), now_iso()))
    db.commit()
    return jsonify({'ok': True, 'id': srid})

@app.get('/api/skill-requests/my')
@require_auth
def my_skill_requests():
    user = request.user
    db = get_db()
    rows = db.execute('SELECT * FROM skill_requests WHERE buyer_id=? OR seller_id=? ORDER BY created_at DESC', (user['id'], user['id'])).fetchall()
    items = []
    for r in rows:
        d = row_to_dict(r)
        items.append({
            'id':d['id'],'skillId':d['skill_id'],'sellerId':d['seller_id'],'buyerId':d['buyer_id'],'buyerName':d['buyer_name'],
            'title':d['title'],'message':d['message'],'budget':d['budget'],'status':d['status'],'date':d['date']
        })
    return jsonify({'ok': True, 'items': items})

@app.put('/api/skill-requests/<rid>')
@require_auth
def update_skill_request(rid):
    user = request.user
    data = request.get_json(force=True) or {}
    db = get_db()
    row = db.execute('SELECT * FROM skill_requests WHERE id=?', (rid,)).fetchone()
    if not row: return jsonify({'ok':False,'error':'Not found'}), 404
    roles = parse_json_field(user['roles'], [])
    if row['seller_id'] != user['id'] and 'admin' not in roles:
        return jsonify({'ok':False,'error':'Not allowed'}), 403
    status = data.get('status')
    if status in ('pending','completed','cancelled'):
        db.execute('UPDATE skill_requests SET status=? WHERE id=?', (status, rid))
        db.commit()
    return jsonify({'ok': True})


# ---------------------- CONTACT / ADMIN ----------------------

@app.post('/api/contact')
def create_contact():
    data = request.get_json(force=True) or {}
    name = (data.get('name') or '').strip()
    email = (data.get('email') or '').strip()
    subject = (data.get('subject') or '').strip()
    message = (data.get('message') or '').strip()
    if not all([name,email,subject,message]):
        return jsonify({'ok': False, 'error': 'All fields are required.'}), 400
    db = get_db()
    mid = uid('msg')
    db.execute('''INSERT INTO contact_messages (id,name,email,subject,message,date,status,created_at)
        VALUES (?,?,?,?,?,?,?,?)''', (mid, name, email, subject, message, today(), 'open', now_iso()))
    db.commit()
    return jsonify({'ok': True, 'id': mid})

@app.get('/api/admin/overview')
@require_admin
def admin_overview():
    db = get_db()
    users = [user_public(u) for u in rows_to_dicts(db.execute('SELECT * FROM users ORDER BY created_at DESC').fetchall())]
    messages = rows_to_dicts(db.execute('SELECT * FROM contact_messages ORDER BY created_at DESC').fetchall())
    businesses = rows_to_dicts(db.execute('SELECT id,name,owner_name,category,city,status,created_at FROM businesses ORDER BY created_at DESC').fetchall())
    products = rows_to_dicts(db.execute('SELECT id,name,seller_name,category,city,price,stock,created_at FROM products ORDER BY created_at DESC').fetchall())
    food_items = rows_to_dicts(db.execute('SELECT id,name,cook_name,area,price,available,created_at FROM food_items ORDER BY created_at DESC').fetchall())
    skills = rows_to_dicts(db.execute('SELECT id,title,seller_name,category,city,price,created_at FROM skills ORDER BY created_at DESC').fetchall())
    orders = rows_to_dicts(db.execute('SELECT id,customer_name,total,status,date FROM orders ORDER BY created_at DESC').fetchall())
    food_orders = rows_to_dicts(db.execute('SELECT id,food_name,customer_name,total,status,date FROM food_orders ORDER BY created_at DESC').fetchall())
    return jsonify({'ok': True, 'users': users, 'messages': messages, 'businesses': businesses, 'products': products, 'foodItems': food_items, 'skills': skills, 'orders': orders, 'foodOrders': food_orders})

@app.put('/api/admin/messages/<mid>')
@require_admin
def admin_update_message(mid):
    data = request.get_json(force=True) or {}
    status = data.get('status','open')
    if status not in ('open','resolved'): status = 'open'
    db = get_db()
    db.execute('UPDATE contact_messages SET status=? WHERE id=?', (status, mid))
    db.commit()
    return jsonify({'ok': True})

@app.delete('/api/admin/users/<uid_>')
@require_admin
def admin_delete_user(uid_):
    if request.user['id'] == uid_:
        return jsonify({'ok': False, 'error': 'You cannot remove your own admin account.'}), 400
    db = get_db()
    db.execute('DELETE FROM users WHERE id=?', (uid_,))
    db.commit()
    return jsonify({'ok': True})

@app.delete('/api/admin/listings/<kind>/<item_id>')
@require_admin
def admin_delete_listing(kind, item_id):
    table = {'businesses':'businesses','products':'products','food_items':'food_items','skills':'skills','foodItems':'food_items'}.get(kind)
    if not table: return jsonify({'ok':False,'error':'Invalid type'}), 400
    db = get_db()
    db.execute(f'DELETE FROM {table} WHERE id=?', (item_id,))
    db.commit()
    return jsonify({'ok': True})

@app.post('/api/admin/reset-demo')
@require_admin
def admin_reset():
    # Disabled by default for safety. Enable only for explicit local maintenance.
    if os.environ.get('ALLOW_DEMO_RESET') != '1':
        return jsonify({'ok': False, 'error': 'This action is disabled on this deployment.'}), 403
    db = get_db()
    db.close()
    if os.path.exists(DB_PATH):
        os.remove(DB_PATH)
    init_db()
    seed_db()
    return jsonify({'ok': True, 'message': 'Database reset to sample data.'})


# ---------------------- DASHBOARD / BOOTSTRAP ----------------------

@app.get('/api/dashboard')
@require_auth
def dashboard():
    user = request.user
    uid_ = user['id']
    db = get_db()
    cook = db.execute('SELECT * FROM cooks WHERE user_id=?', (uid_,)).fetchone()
    cook_id = cook['id'] if cook else None

    my_businesses = rows_to_dicts(db.execute('SELECT * FROM businesses WHERE owner_id=? ORDER BY created_at DESC', (uid_,)).fetchall())
    my_products = rows_to_dicts(db.execute('SELECT * FROM products WHERE seller_id=? ORDER BY created_at DESC', (uid_,)).fetchall())
    my_orders = []
    for o in db.execute('SELECT * FROM orders WHERE user_id=? ORDER BY created_at DESC', (uid_,)).fetchall():
        od = row_to_dict(o)
        od['items'] = rows_to_dicts(db.execute('SELECT * FROM order_items WHERE order_id=?', (o['id'],)).fetchall())
        # normalize
        od['customerName']=od.pop('customer_name'); od['paymentMethod']=od.pop('payment_method'); od['paymentStatus']=od.pop('payment_status'); od['userId']=od.pop('user_id')
        for it in od['items']:
            it['productId']=it.pop('product_id'); it['sellerId']=it.pop('seller_id'); it['sellerName']=it.pop('seller_name'); it['orderId']=it.pop('order_id')
        my_orders.append(od)
    my_skills = rows_to_dicts(db.execute('SELECT * FROM skills WHERE seller_id=? ORDER BY created_at DESC', (uid_,)).fetchall())
    for s in my_skills:
        s['sellerId']=s.pop('seller_id'); s['sellerName']=s.pop('seller_name'); s['deliveryTime']=s.pop('delivery_time'); s['reviewsCount']=s.pop('reviews_count'); s['includes']=parse_json_field(s.get('includes'),[])

    my_cook = None
    my_food_items = []
    if cook:
        c = row_to_dict(cook)
        c['userId']=c.pop('user_id'); c['kitchenName']=c.pop('kitchen_name'); c['reviewsCount']=c.pop('reviews_count'); c['specialties']=parse_json_field(c.get('specialties'),[])
        my_cook = c
        for f in db.execute('SELECT * FROM food_items WHERE cook_id=? ORDER BY created_at DESC', (cook_id,)).fetchall():
            d=row_to_dict(f); d['cookId']=d.pop('cook_id'); d['cookName']=d.pop('cook_name'); d['kitchenName']=d.pop('kitchen_name'); d['available']=bool(d['available']); my_food_items.append(d)

    # interests
    interests_in = rows_to_dicts(db.execute('''SELECT ii.*, b.name as business_name FROM investment_interests ii JOIN businesses b ON b.id=ii.business_id WHERE b.owner_id=? ORDER BY ii.date DESC''', (uid_,)).fetchall())
    interests_out = rows_to_dicts(db.execute('''SELECT ii.*, b.name as business_name FROM investment_interests ii JOIN businesses b ON b.id=ii.business_id WHERE ii.investor_id=? ORDER BY ii.date DESC''', (uid_,)).fetchall())
    def norm_interest(x):
        return {'id':x['id'],'businessId':x['business_id'],'businessName':x['business_name'],'investorId':x['investor_id'],'investorName':x['investor_name'],'amount':x['amount'],'message':x['message'],'date':x['date'],'status':x['status']}
    interests_in = [norm_interest(x) for x in interests_in]
    interests_out = [norm_interest(x) for x in interests_out]

    skill_reqs_in = rows_to_dicts(db.execute('SELECT * FROM skill_requests WHERE seller_id=? ORDER BY created_at DESC', (uid_,)).fetchall())
    skill_reqs_out = rows_to_dicts(db.execute('SELECT * FROM skill_requests WHERE buyer_id=? ORDER BY created_at DESC', (uid_,)).fetchall())
    def norm_sr(x):
        return {'id':x['id'],'skillId':x['skill_id'],'sellerId':x['seller_id'],'buyerId':x['buyer_id'],'buyerName':x['buyer_name'],'title':x['title'],'message':x['message'],'budget':x['budget'],'status':x['status'],'date':x['date']}
    skill_reqs_in = [norm_sr(x) for x in skill_reqs_in]
    skill_reqs_out = [norm_sr(x) for x in skill_reqs_out]

    food_orders_in = []
    food_orders_out = []
    for r in db.execute('SELECT * FROM food_orders WHERE customer_id=? ORDER BY created_at DESC', (uid_,)).fetchall():
        d=row_to_dict(r); food_orders_out.append({'id':d['id'],'foodId':d['food_id'],'foodName':d['food_name'],'cookId':d['cook_id'],'customerId':d['customer_id'],'customerName':d['customer_name'],'qty':d['qty'],'total':d['total'],'note':d['note'],'fulfilment':d['fulfilment'],'area':d['area'],'status':d['status'],'date':d['date']})
    if cook_id:
        for r in db.execute('SELECT * FROM food_orders WHERE cook_id=? ORDER BY created_at DESC', (cook_id,)).fetchall():
            d=row_to_dict(r); food_orders_in.append({'id':d['id'],'foodId':d['food_id'],'foodName':d['food_name'],'cookId':d['cook_id'],'customerId':d['customer_id'],'customerName':d['customer_name'],'qty':d['qty'],'total':d['total'],'note':d['note'],'fulfilment':d['fulfilment'],'area':d['area'],'status':d['status'],'date':d['date']})

    incoming_orders = []
    for o in db.execute('''SELECT DISTINCT o.* FROM orders o JOIN order_items oi ON oi.order_id=o.id
                           WHERE oi.seller_id=? ORDER BY o.created_at DESC''', (uid_,)).fetchall():
        incoming_orders.append(order_payload(db, o, 'seller'))

    return jsonify({
        'ok': True,
        'user': user_public(user),
        'myBusinesses': my_businesses,
        'myProducts': my_products,
        'myOrders': my_orders,
        'incomingOrders': incoming_orders,
        'mySkills': my_skills,
        'myCook': my_cook,
        'myFoodItems': my_food_items,
        'interestsIn': interests_in,
        'interestsOut': interests_out,
        'skillRequestsIn': skill_reqs_in,
        'skillRequestsOut': skill_reqs_out,
        'foodOrdersIn': food_orders_in,
        'foodOrdersOut': food_orders_out,
    })

@app.get('/api/health')
def health():
    return jsonify({'ok': True, 'status': 'healthy'})

@app.get('/api/config/public')
def public_config():
    return jsonify({
        'ok': True,
        'appName': 'Pakistan Rise',
        'mode': 'production' if os.environ.get('FLASK_ENV') == 'production' else 'server',
        'demoResetEnabled': os.environ.get('ALLOW_DEMO_RESET') == '1',
        'features': {
            'database': True,
            'auth': True,
            'cashOnDelivery': True,
            'stripeConfigured': bool(os.environ.get('STRIPE_SECRET_KEY'))
        }
    })

# ---------------------- STATIC / FRONTEND ----------------------

@app.route('/')
def serve_index():
    return send_from_directory(ROOT_DIR, 'index.html')

@app.route('/<path:path>')
def serve_static(path):
    # Never serve backend source, database, logs, or hidden files.
    safe = path.replace('\\', '/').lstrip('/')
    lower = safe.lower()
    blocked_prefixes = ('backend/', '.git/', '.env')
    blocked_exact = {'server_out.log','server_err.log','server_out2.log','server_err2.log'}
    if lower.startswith(blocked_prefixes) or lower in blocked_exact or lower.endswith(('.db','.sqlite','.sqlite3','.py','.pyc','.log','.env')):
        return jsonify({'ok': False, 'error': 'Not found'}), 404
    full = os.path.join(ROOT_DIR, safe)
    if os.path.exists(full) and os.path.isfile(full):
        return send_from_directory(ROOT_DIR, safe)
    # html fallback (only for page-like paths)
    if not safe.endswith('.html') and '.' not in os.path.basename(safe):
        html_path = os.path.join(ROOT_DIR, safe + '.html')
        if os.path.exists(html_path):
            return send_from_directory(ROOT_DIR, safe + '.html')
    return jsonify({'ok': False, 'error': 'Not found'}), 404


def ensure_initial_admin():
    # For a clean production database (DISABLE_SEED=1), create one admin from env.
    email = (os.environ.get('INITIAL_ADMIN_EMAIL') or '').strip().lower()
    password = os.environ.get('INITIAL_ADMIN_PASSWORD') or ''
    if not email or not password:
        return
    db = sqlite3.connect(DB_PATH)
    db.row_factory = sqlite3.Row
    exists = db.execute('SELECT id FROM users WHERE email=?', (email,)).fetchone()
    if not exists:
        db.execute('''INSERT INTO users (id,name,email,password_hash,role,roles,city,neighbourhood,bio,phone,created_at)
            VALUES (?,?,?,?,?,?,?,?,?,?,?)''',
            (uid('u'), 'Administrator', email, generate_password_hash(password), 'admin', json.dumps(['admin']), '', '', '', '', now_iso()))
        db.commit()
    db.close()

if __name__ == '__main__':
    init_db()
    # First-run sample data is optional. Set DISABLE_SEED=1 for an empty production database.
    if os.environ.get('DISABLE_SEED') != '1':
        seed_db()
    ensure_initial_admin()
    print(f"Pakistan Rise server running on http://127.0.0.1:{PORT}")
    print(f"Database: {DB_PATH}")
    app.run(host='0.0.0.0', port=PORT, debug=os.environ.get('FLASK_DEBUG','0') == '1')
