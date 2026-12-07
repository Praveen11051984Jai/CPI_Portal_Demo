from datetime import datetime, timedelta, timezone
from typing import Iterable, Optional

from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from jose import JWTError, jwt
from passlib.context import CryptContext
from sqlalchemy.orm import Session

from app.config import get_settings
from app.database import get_db
from app.models import User

settings = get_settings()
pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/auth/login")

ROLES = [
    "Super User / Admin",
    "Approver",
    "Finance",
    "Booking Team",
    "Reservation Team",
    "HR",
]


def verify_password(plain_password: str, hashed_password: str) -> bool:
    return pwd_context.verify(plain_password, hashed_password)


def get_password_hash(password: str) -> str:
    return pwd_context.hash(password)


def create_access_token(data: dict, expires_delta: Optional[timedelta] = None) -> str:
    to_encode = data.copy()
    expire = datetime.now(timezone.utc) + (
        expires_delta or timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
    )
    to_encode.update({"exp": expire})
    return jwt.encode(to_encode, settings.SECRET_KEY, algorithm=settings.ALGORITHM)


def get_current_user(
    token: str = Depends(oauth2_scheme), db: Session = Depends(get_db)
) -> User:
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )
    try:
        payload = jwt.decode(token, settings.SECRET_KEY, algorithms=[settings.ALGORITHM])
        username: Optional[str] = payload.get("sub")
        if username is None:
            raise credentials_exception
    except JWTError:
        raise credentials_exception

    user = db.query(User).filter(User.username == username).first()
    if user is None or not user.active:
        raise credentials_exception
    return user


def require_roles(allowed_roles: Iterable[str]):
    allowed = set(allowed_roles)
    if "Booking Team" in allowed:
        allowed.add("Reservation Team")

    def _dependency(current_user: User = Depends(get_current_user)) -> User:
        if current_user.role == "Super User / Admin":
            return current_user
        if current_user.role in allowed:
            return current_user
        if "Approver" in allowed and current_user.approver:
            return current_user
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Role '{current_user.role}' is not authorized for this action",
        )

    return _dependency


def is_agent_user(user: User) -> bool:
    """Reservation/Booking agents are strictly isolated to their own records."""
    return user.role in ("Booking Team", "Reservation Team") and not user.approver


def can_access_owned_record(record, user: User) -> bool:
    if not is_agent_user(user):
        return True
    owner = getattr(record, "owner_agent", None)
    creator_id = getattr(record, "created_by_user_id", None)
    return owner == user.username or (creator_id is not None and creator_id == user.id)


def assert_owned_access(record, user: User, label: str = "Record") -> None:
    if not can_access_owned_record(record, user):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Access denied: {label} belongs to another agent",
        )
