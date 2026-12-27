import hashlib
import os
import secrets
import sqlite3
from typing import Optional

from fastapi import FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

# Настройки вынесены в переменные окружения
DB_NAME = os.getenv("DB_NAME", "kinosphere.db")
SECRET_PEPPER = os.getenv("SECRET_PEPPER", "default_dev_pepper")
DEMO_USER_EMAIL = os.getenv("DEMO_USER_EMAIL", "demo@kinosphere.ru")
DEMO_USER_PASSWORD = os.getenv("DEMO_USER_PASSWORD", "DemoUser2026")

app = FastAPI(title="КиноСфера API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

ACTIVE_SESSIONS: dict[str, int] = {}

def get_db():
    conn = sqlite3.connect(DB_NAME)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    return conn

def hash_password(password: str) -> str:
    salt = os.urandom(16).hex()
    salted_pwd = f"{password}{SECRET_PEPPER}".encode("utf-8")
    dk = hashlib.pbkdf2_hmac("sha256", salted_pwd, salt.encode("utf-8"), 100_000)
    return f"{salt}${dk.hex()}"

def verify_password(password: str, stored_hash: str) -> bool:
    try:
        salt, key_hex = stored_hash.split("$")
        salted_pwd = f"{password}{SECRET_PEPPER}".encode("utf-8")
        dk = hashlib.pbkdf2_hmac("sha256", salted_pwd, salt.encode("utf-8"), 100_000)
        return secrets.compare_digest(dk.hex(), key_hex)
    except ValueError:
        return False

def init_db():
    conn = get_db()
    cursor = conn.cursor()

    cursor.execute("""
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT NOT NULL UNIQUE,
            email TEXT NOT NULL UNIQUE,
            password_hash TEXT NOT NULL
        );
    """)

    cursor.execute("""
        CREATE TABLE IF NOT EXISTS media_items (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            title TEXT NOT NULL,
            type TEXT NOT NULL,
            genre TEXT NOT NULL,
            genre_label TEXT NOT NULL,
            year INTEGER NOT NULL,
            rating REAL NOT NULL,
            director TEXT NOT NULL,
            country TEXT NOT NULL,
            duration TEXT NOT NULL,
            tagline TEXT NOT NULL,
            description TEXT NOT NULL
        );
    """)

    cursor.execute("""
        CREATE TABLE IF NOT EXISTS watchlist (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            media_id INTEGER NOT NULL,
            is_watched INTEGER NOT NULL DEFAULT 0,
            UNIQUE(user_id, media_id),
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
            FOREIGN KEY (media_id) REFERENCES media_items(id) ON DELETE CASCADE
        );
    """)

    cursor.execute("SELECT COUNT(*) FROM media_items;")
    if cursor.fetchone()[0] == 0:
        initial_media = [
            ("Дюна: Часть вторая", "movie", "sci-fi", "Фантастика, Приключения", 2024, 8.4, "Дени Вильнёв", "США, Канада", "166 мин", "Да здравствуют борцы", "Пол Атрейдес объединяется с Чани и фрименами, чтобы отомстить заговорщикам, уничтожившим его семью."),
            ("Оппенгеймер", "movie", "drama", "Биография, Драма", 2023, 8.2, "Кристофер Нолан", "США, Великобритания", "180 мин", "Мир навсегда изменится", "История жизни американского физика-теоретика Роберта Оппенгеймера, стоявшего во главе первых разработок ядерного оружия."),
            ("Аватар: Путь воды", "movie", "sci-fi", "Фантастика, Боевик", 2022, 7.8, "Джеймс Кэмерон", "США", "192 мин", "Возвращение на Пандору", "Джейк Салли и Нейтири вынуждены покинуть свой дом и исследовать различные регионы Пандоры, чтобы спасти семью."),
            ("Бэтмен", "movie", "detective", "Детектив, Триллер", 2022, 7.9, "Мэтт Ривз", "США", "176 мин", "Разоблачи ложь", "После двух лет поисков правосудия на улицах Готэма Бэтмен сталкивается с серийным убийцей Загадочником."),
            ("Джентльмены", "movie", "comedy", "Криминал, Комедия", 2019, 8.5, "Гай Ричи", "Великобритания, США", "113 мин", "Криминал высшего класса", "Талантливый выпускник Оксфорда решает продать свою прибыльную нелегальную империю династии миллиардеров."),
            ("Достать ножи", "movie", "detective", "Детектив, Комедия", 2019, 8.1, "Райан Джонсон", "США", "130 мин", "У каждого есть мотив", "Частный детектив Бенуа Блан расследует загадочную смерть известного автора криминальных романов в его особняке."),
            ("Уэнсдэй (1 сезон)", "series", "fantasy", "Фэнтези, Комедия", 2022, 8.0, "Тим Бёртон", "США", "8 серий по 50 мин", "Умная, саркастичная и немного мёртвая внутри", "Уэнсдэй Аддамс пытается овладеть экстрасенсорными способностями и разгадать тайну, в которую были втянуты её родители."),
            ("Одни из нас (1 сезон)", "series", "drama", "Фантастика, Драма", 2023, 8.2, "Крейг Мэйзин", "США, Канада", "9 серий по 55 мин", "Когда ты потерялся во тьме, ищи свет", "Контрабандист Джоэл сопровождает девочку-подростка Элли через постапокалиптические Соединённые Штаты."),
            ("Игра престолов", "series", "fantasy", "Фэнтези, Драма", 2011, 9.2, "Алан Тейлор", "США, Великобритания", "8 сезонов", "Зима близко", "Благородные дома Вестероса ведут беспощадную борьбу за Железный трон на фоне пробуждения древнего зла."),
            ("Очень странные дела", "series", "sci-fi", "Фантастика, Ужасы", 2016, 8.4, "Братья Даффер", "США", "4 сезона", "Мир переворачивается", "В тихом провинциальном городке таинственно исчезает мальчик, а его друзья встречают девочку с необычными способностями."),
            ("Черное зеркало", "series", "sci-fi", "Фантастика, Триллер", 2011, 8.5, "Чарли Брукер", "Великобритания", "6 сезонов", "Будущее уже наступило", "Антология, исследующая тёмную сторону влияния современных технологий на общество и личность человека."),
            ("Аркейн", "series", "fantasy", "Анимация, Фэнтези", 2021, 8.7, "Паскаль Шаррю", "США, Франция", "2 сезона", "Каждый из нас стал тем, кем его сделали", "История зарождения конфликта между утопическим Пилтовером и подземным Зауном на фоне судьбы двух сестёр."),
            ("Интерстеллар", "movie", "sci-fi", "Фантастика, Драма", 2014, 8.6, "Кристофер Нолан", "США, Великобритания", "169 мин", "Следующий шаг человечества станет величайшим", "Команда исследователей отправляется сквозь червоточину в космосе, чтобы найти новую пригодную для жизни планету."),
            ("Начало", "movie", "sci-fi", "Фантастика, Триллер", 2010, 8.7, "Кристофер Нолан", "США, Великобритания", "148 мин", "Твой разум — место преступления", "Специалист по краже секретов из подсознания получает обратное задание — внедрить идею в разум человека."),
            ("Бегущий по лезвию 2049", "movie", "sci-fi", "Фантастика, Детектив", 2017, 7.8, "Дени Вильнёв", "США, Канада", "164 мин", "Ключ к будущему наконец найден", "Офицер полиции Кей раскрывает давно похороненную тайну, способную погрузить остатки общества в хаос.")
        ]
        cursor.executemany("""
            INSERT INTO media_items (title, type, genre, genre_label, year, rating, director, country, duration, tagline, description)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
        """, initial_media)

    # Автоматическое создание тестовой учётной записи для проверки преподавателем
    demo_exists = cursor.execute("SELECT id FROM users WHERE email = ?;", (DEMO_USER_EMAIL,)).fetchone()
    if not demo_exists:
        cursor.execute(
            "INSERT INTO users (username, email, password_hash) VALUES (?, ?, ?);",
            ("Тестовый пользователь", DEMO_USER_EMAIL, hash_password(DEMO_USER_PASSWORD))
        )
        demo_id = cursor.lastrowid
        cursor.execute("INSERT INTO watchlist (user_id, media_id, is_watched) VALUES (?, ?, 0);", (demo_id, 12))
        cursor.execute("INSERT INTO watchlist (user_id, media_id, is_watched) VALUES (?, ?, 1);", (demo_id, 1))

    conn.commit()
    conn.close()
    
init_db()

class UserRegister(BaseModel):
    username: str = Field(..., min_length=2, max_length=30)
    email: str = Field(..., min_length=5)
    password: str = Field(..., min_length=4)

class UserLogin(BaseModel):
    email: str
    password: str

class WatchlistAdd(BaseModel):
    media_id: int

class WatchlistToggle(BaseModel):
    is_watched: bool

def get_current_user(authorization: Optional[str] = Header(None)) -> dict:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Требуется авторизация (войдите в аккаунт)")
    token = authorization.replace("Bearer ", "").strip()
    user_id = ACTIVE_SESSIONS.get(token)
    if not user_id:
        raise HTTPException(status_code=401, detail="Сессия недействительна. Выполните вход заново")
    conn = get_db()
    user = conn.execute("SELECT id, username, email FROM users WHERE id = ?;", (user_id,)).fetchone()
    conn.close()
    if not user:
        raise HTTPException(status_code=401, detail="Пользователь не найден")
    return dict(user)

@app.post("/api/register")
def register(data: UserRegister):
    conn = get_db()
    cursor = conn.cursor()
    existing = cursor.execute(
        "SELECT id FROM users WHERE email = ? OR username = ?;",
        (data.email.strip(), data.username.strip())
    ).fetchone()
    if existing:
        conn.close()
        raise HTTPException(status_code=400, detail="Пользователь с таким email или именем уже существует")
    pwd_hash = hash_password(data.password)
    cursor.execute(
        "INSERT INTO users (username, email, password_hash) VALUES (?, ?, ?);",
        (data.username.strip(), data.email.strip(), pwd_hash)
    )
    user_id = cursor.lastrowid
    cursor.execute("INSERT INTO watchlist (user_id, media_id, is_watched) VALUES (?, ?, 0);", (user_id, 12))
    cursor.execute("INSERT INTO watchlist (user_id, media_id, is_watched) VALUES (?, ?, 1);", (user_id, 1))
    conn.commit()
    conn.close()
    token = secrets.token_hex(24)
    ACTIVE_SESSIONS[token] = user_id
    return {"token": token, "user": {"id": user_id, "username": data.username.strip(), "email": data.email.strip()}}

@app.post("/api/login")
def login(data: UserLogin):
    conn = get_db()
    user = conn.execute(
        "SELECT id, username, email, password_hash FROM users WHERE email = ?;",
        (data.email.strip(),)
    ).fetchone()
    conn.close()
    if not user or not verify_password(data.password, user["password_hash"]):
        raise HTTPException(status_code=401, detail="Неверный email или пароль")
        token = secrets.token_hex(24)
    ACTIVE_SESSIONS[token] = user_id
    return {"token": token, "user": {"id": user_id, "username": data.username.strip(), "email": data.email.strip()}}

@app.post("/api/login")
def login(data: UserLogin):
    conn = get_db()
    user = conn.execute(
        "SELECT id, username, email, password_hash FROM users WHERE email = ?;",
        (data.email.strip(),)
    ).fetchone()
    conn.close()
    if not user or not verify_password(data.password, user["password_hash"]):
        raise HTTPException(status_code=401, detail="Неверный email или пароль")
    token = secrets.token_hex(24)
    ACTIVE_SESSIONS[token] = user["id"]
    return {"token": token, "user": {"id": user["id"], "username": user["username"], "email": user["email"]}}

@app.get("/api/media")
def get_media_list():
    init_db()
    conn = get_db()
    rows = conn.execute("SELECT * FROM media_items ORDER BY rating DESC;").fetchall()
    conn.close()
    return [dict(row) for row in rows]

@app.get("/api/media/{media_id}")
def get_media_item(media_id: int):
    conn = get_db()
    row = conn.execute("SELECT * FROM media_items WHERE id = ?;", (media_id,)).fetchone()
    conn.close()
    if not row:
        raise HTTPException(status_code=404, detail="Фильм или сериал не найден в базе")
    return dict(row)

@app.get("/api/watchlist")
def get_watchlist(authorization: Optional[str] = Header(None)):
    user = get_current_user(authorization)
    conn = get_db()
    rows = conn.execute("""
        SELECT w.id AS watchlist_id, w.is_watched, m.*
        FROM watchlist w
        JOIN media_items m ON w.media_id = m.id
        WHERE w.user_id = ?
        ORDER BY w.id DESC;
    """, (user["id"],)).fetchall()
    conn.close()
    return {"user": user, "items": [dict(row) for row in rows]}

@app.post("/api/watchlist")
def add_to_watchlist(payload: WatchlistAdd, authorization: Optional[str] = Header(None)):
    user = get_current_user(authorization)
    conn = get_db()
    media = conn.execute("SELECT id FROM media_items WHERE id = ?;", (payload.media_id,)).fetchone()
    if not media:
        conn.close()
        raise HTTPException(status_code=404, detail="Элемент не найден")
    try:
        conn.execute(
            "INSERT INTO watchlist (user_id, media_id, is_watched) VALUES (?, ?, 0);",
            (user["id"], payload.media_id)
        )
        conn.commit()
    except sqlite3.IntegrityError:
        conn.close()
        raise HTTPException(status_code=400, detail="Этот материал уже есть в вашем списке «Избранное»")
    conn.close()
    return {"status": "added"}

@app.patch("/api/watchlist/{watchlist_id}")
def toggle_watched(watchlist_id: int, payload: WatchlistToggle, authorization: Optional[str] = Header(None)):
    user = get_current_user(authorization)
    conn = get_db()
    conn.execute(
        "UPDATE watchlist SET is_watched = ? WHERE id = ? AND user_id = ?;",
        (1 if payload.is_watched else 0, watchlist_id, user["id"])
    )
    conn.commit()
    conn.close()
    return {"status": "updated"}

@app.delete("/api/watchlist/{watchlist_id}")
def delete_from_watchlist(watchlist_id: int, authorization: Optional[str] = Header(None)):
    user = get_current_user(authorization)
    conn = get_db()
    conn.execute("DELETE FROM watchlist WHERE id = ? AND user_id = ?;", (watchlist_id, user["id"]))
    conn.commit()
    conn.close()
    return {"status": "deleted"}

app.mount("/css", StaticFiles(directory="css"), name="css")
app.mount("/js", StaticFiles(directory="js"), name="js")

@app.get("/")
def serve_index():
    return FileResponse("index.html")

@app.get("/{page_name}.html")
def serve_html(page_name: str):
    file_path = f"{page_name}.html"
    if os.path.exists(file_path):
        return FileResponse(file_path)
    return FileResponse("404.html", status_code=404)
