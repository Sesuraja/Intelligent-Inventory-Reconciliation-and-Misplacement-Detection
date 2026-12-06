from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer, OAuth2PasswordRequestForm
from sqlalchemy.orm import Session
from sqlalchemy import func
from datetime import timedelta
from typing import Dict, Any, List

from app.core.database import get_db
from app.core.security import verify_password, create_access_token, decode_access_token
from app.core.config import settings
from app.models.user import User, Role, RolePermission
from app.models.discrepancy import VerificationLog
from app.models.audit import AuditLog

router = APIRouter(prefix="/auth", tags=["Authentication"])
oauth2_scheme = OAuth2PasswordBearer(tokenUrl=f"{settings.API_V1_STR}/auth/login", auto_error=False)

def get_current_user(token: str = Depends(oauth2_scheme), db: Session = Depends(get_db)) -> User:
    """
    Validates JWT Bearer tokens and returns the active authenticated user.
    Enforces strict signature verification and expiration checking.
    """
    if not token:
        if settings.REQUIRE_AUTH:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Authentication token required",
                headers={"WWW-Authenticate": "Bearer"}
            )
        # Development / evaluation fallback to first operator user
        user = db.query(User).first()
        if user:
            return user
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="No registered users found in warehouse database",
            headers={"WWW-Authenticate": "Bearer"}
        )
    
    payload = decode_access_token(token)
    if not payload:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired authentication token",
            headers={"WWW-Authenticate": "Bearer"}
        )
    
    email = payload.get("sub")
    if not email:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid token payload: missing subject identity",
            headers={"WWW-Authenticate": "Bearer"}
        )

    user = db.query(User).filter(User.email == email).first()
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authenticated user account not found or deactivated",
            headers={"WWW-Authenticate": "Bearer"}
        )
    return user

@router.post("/login")
def login(form_data: OAuth2PasswordRequestForm = Depends(), db: Session = Depends(get_db)):
    """
    Authenticates user credentials against bcrypt hashes and issues a cryptographically signed JWT.
    Rejects any unverified password attempts.
    """
    clean_login = (form_data.username or "").strip().lower()
    user = db.query(User).filter(
        (func.lower(User.email) == clean_login) | (func.lower(User.name) == clean_login)
    ).first()
    if not user or not verify_password(form_data.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect email or password",
            headers={"WWW-Authenticate": "Bearer"}
        )
    
    role_name = user.role.role_name if user.role else "Warehouse Operator"
    access_token = create_access_token(
        data={"sub": user.email, "role": role_name, "uid": user.id}
    )
    return {
        "access_token": access_token,
        "token_type": "bearer",
        "user": {
            "id": user.id,
            "name": user.name,
            "email": user.email,
            "role": role_name
        }
    }

@router.post("/refresh")
def refresh_token(current_user: User = Depends(get_current_user)):
    """Refreshes the JWT access token for an active user session."""
    role_name = current_user.role.role_name if current_user.role else "Warehouse Operator"
    access_token = create_access_token(
        data={"sub": current_user.email, "role": role_name, "uid": current_user.id}
    )
    return {
        "access_token": access_token,
        "token_type": "bearer",
        "user": {
            "id": current_user.id,
            "name": current_user.name,
            "email": current_user.email,
            "role": role_name
        }
    }

@router.post("/logout")
def logout(current_user: User = Depends(get_current_user)):
    """Records user session logout."""
    return {"success": True, "message": f"User {current_user.email} successfully logged out"}

@router.get("/me")
def get_me(current_user: User = Depends(get_current_user)):
    """Returns the authenticated user profile and permissions."""
    return {
        "id": current_user.id,
        "name": current_user.name,
        "email": current_user.email,
        "role": current_user.role.role_name if current_user.role else "Warehouse Operator",
        "created_at": current_user.created_at
    }

NAV_MODULES: List[Dict[str, str]] = [
    {"key": "dashboard", "label": "Dashboard (KPIs & Overview)", "group": "Application Navigation"},
    {"key": "wms", "label": "WMS Operations (Master Stock & Transactions)", "group": "Application Navigation"},
    {"key": "inventory", "label": "Inventory (Products, Tags, Readers, Antennas, Cycle Counts)", "group": "Application Navigation"},
    {"key": "monitoring", "label": "Live Monitoring (3D Warehouse & Event Stream)", "group": "Application Navigation"},
    {"key": "exceptions", "label": "AI Exceptions (Discrepancies, Verifications, Ground Truth, Alerts & Faults)", "group": "Application Navigation"},
    {"key": "history", "label": "History (7-Day Real-Time Audit & Activity Log)", "group": "Application Navigation"},
    {"key": "reports", "label": "Reports (Reconciliation & PDF/Excel/CSV/JSON Exports)", "group": "Application Navigation"},
    {"key": "settings", "label": "Settings (System, Gateway & API Config)", "group": "Supporting Pages"},
    {"key": "users", "label": "User & Roles (RBAC & Accounts)", "group": "Supporting Pages"},
    {"key": "help", "label": "Help & Documentation", "group": "Supporting Pages"},
]


def _default_allowed(role_name: str, module_key: str) -> bool:
    r = (role_name or "").lower()
    if "admin" in r:
        return True
    if "manager" in r or "supervisor" in r:
        return module_key not in ("settings", "users")
    if "engineer" in r or "analyst" in r or "tech" in r:
        return module_key in ("dashboard", "inventory", "monitoring", "exceptions", "history", "reports", "settings", "help")
    if "viewer" in r or "auditor" in r:
        return module_key in ("dashboard", "history", "reports", "help")
    # Default Operator
    return module_key in ("dashboard", "inventory", "wms", "monitoring", "exceptions", "history", "help")


def _ensure_rbac_seeded(db: Session) -> List[Role]:
    RolePermission.__table__.create(bind=db.get_bind(), checkfirst=True)
    roles = db.query(Role).order_by(Role.id.asc()).all()
    if not roles:
        default_roles = [
            ("Administrator", "Full system access across all navigation menus and security controls"),
            ("Warehouse Manager", "Operational oversight, discrepancy approval, reports, and history"),
            ("Warehouse Operator", "Floor operations, tag scanning, WMS portal, and exception verification"),
            ("Technical Engineer", "Hardware calibration, reader diagnostics, and system settings"),
        ]
        for r_name, r_desc in default_roles:
            db.add(Role(role_name=r_name, description=r_desc))
        db.commit()
        roles = db.query(Role).order_by(Role.id.asc()).all()

    valid_keys = {m["key"] for m in NAV_MODULES}
    changed = False
    for role in roles:
        existing_map = {p.module_key: p for p in role.permissions}
        for mod in NAV_MODULES:
            if mod["key"] not in existing_map:
                db.add(RolePermission(
                    role_id=role.id,
                    module_key=mod["key"],
                    allowed=_default_allowed(role.role_name, mod["key"]),
                ))
                changed = True
        for key, perm in existing_map.items():
            if key not in valid_keys:
                db.delete(perm)
                changed = True
    if changed:
        db.commit()
        db.expire_all()
        roles = db.query(Role).order_by(Role.id.asc()).all()
    return roles


@router.get("/users")
def get_users(db: Session = Depends(get_db)):
    """Returns all registered users and roles with live database activity counts."""
    _ensure_rbac_seeded(db)
    users = db.query(User).order_by(User.id.asc()).all()
    from sqlalchemy import func
    ver_counts = dict(
        db.query(VerificationLog.verified_by_user_id, func.count(VerificationLog.id))
        .filter(VerificationLog.verified_by_user_id.isnot(None))
        .group_by(VerificationLog.verified_by_user_id)
        .all()
    )
    audit_counts = dict(
        db.query(AuditLog.actor, func.count(AuditLog.id))
        .group_by(AuditLog.actor)
        .all()
    )
    return [
        {
            "id": u.id,
            "name": u.name,
            "email": u.email,
            "role": u.role.role_name if u.role else "Warehouse Operator",
            "role_id": u.role_id,
            "role_description": u.role.description if u.role else "",
            "verifications_count": ver_counts.get(u.id, 0),
            "audit_count": audit_counts.get(u.name, 0) + audit_counts.get(u.email, 0),
            "created_at": u.created_at.isoformat() if u.created_at else None,
        }
        for u in users
    ]

@router.post("/users")
def create_user(data: Dict[str, Any], db: Session = Depends(get_db)):
    """Creates a new warehouse user with role-based authorization."""
    email = data.get("email")
    if not email:
        raise HTTPException(status_code=400, detail="Email is required")
    existing = db.query(User).filter(User.email == email).first()
    if existing:
        raise HTTPException(status_code=400, detail="User with this email already exists")
    
    role_name = (data.get("role") or "Administrator").strip()
    if "admin" not in role_name.lower():
        raise HTTPException(status_code=403, detail="Only Administrator accounts can be created")
    from app.models.user import Role
    role = db.query(Role).filter(Role.role_name == role_name).first()
    if not role:
        role = Role(role_name=role_name, description=f"{role_name} Access")
        db.add(role)
        db.commit()
        db.refresh(role)

    from app.core.security import get_password_hash
    pwd = data.get("password", "Warehouse123!")
    user = User(
        name=data.get("name", email.split("@")[0]),
        email=email,
        password_hash=get_password_hash(pwd),
        role_id=role.id
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return {
        "id": user.id,
        "name": user.name,
        "email": user.email,
        "role": role.role_name,
        "created_at": user.created_at.isoformat() if user.created_at else None
    }

@router.patch("/users/{id}")
def update_user(id: int, updates: Dict[str, Any], db: Session = Depends(get_db)):
    """Updates user properties, role, and password in the database."""
    from app.core.security import get_password_hash
    user = db.query(User).filter(User.id == id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    if "name" in updates and updates["name"]:
        user.name = str(updates["name"]).strip()
    if "email" in updates and updates["email"]:
        new_email = str(updates["email"]).strip()
        dup = db.query(User).filter(User.email == new_email, User.id != id).first()
        if dup:
            raise HTTPException(status_code=400, detail="Email is already in use by another account")
        user.email = new_email
    new_pwd = updates.get("password") or updates.get("new_password")
    if new_pwd:
        curr_pwd = updates.get("current_password")
        if curr_pwd is not None and not verify_password(curr_pwd, user.password_hash):
            raise HTTPException(status_code=400, detail="Current password is incorrect")
        user.password_hash = get_password_hash(str(new_pwd))
    if "role" in updates and updates["role"]:
        role_name = str(updates["role"]).strip()
        role = db.query(Role).filter(Role.role_name == role_name).first()
        if not role:
            role = Role(role_name=role_name, description=f"{role_name} Access")
            db.add(role)
            db.commit()
            db.refresh(role)
        user.role_id = role.id
    db.add(AuditLog(
        action="USER_UPDATED",
        entity="User",
        entity_id=str(user.id),
        details={"name": user.name, "email": user.email, "password_changed": bool(new_pwd)},
        actor=user.name,
    ))
    db.commit()
    db.refresh(user)
    return {
        "id": user.id,
        "name": user.name,
        "email": user.email,
        "role": user.role.role_name if user.role else "Warehouse Operator"
    }

@router.delete("/users/{id}")
def delete_user(id: int, db: Session = Depends(get_db)):
    """Deletes a user account."""
    user = db.query(User).filter(User.id == id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    if db.query(User).count() <= 1:
        raise HTTPException(status_code=400, detail="Cannot delete the last remaining user account")
    db.delete(user)
    db.commit()
    return {"success": True, "message": f"User {id} deleted successfully"}


@router.get("/roles")
def get_roles(db: Session = Depends(get_db)):
    """Returns all database roles with user counts."""
    roles = _ensure_rbac_seeded(db)
    return [
        {
            "id": r.id,
            "role_name": r.role_name,
            "description": r.description or "",
            "user_count": len(r.users),
        }
        for r in roles
    ]


@router.post("/roles")
def create_role(data: Dict[str, Any], db: Session = Depends(get_db)):
    """Creates a new database role and seeds default nav permissions."""
    role_name = (data.get("role_name") or "").strip()
    if not role_name:
        raise HTTPException(status_code=400, detail="Role name is required")
    existing = db.query(Role).filter(Role.role_name == role_name).first()
    if existing:
        raise HTTPException(status_code=400, detail="Role already exists")
    role = Role(role_name=role_name, description=(data.get("description") or "").strip() or f"{role_name} Access")
    db.add(role)
    db.commit()
    db.refresh(role)
    _ensure_rbac_seeded(db)
    return {
        "id": role.id,
        "role_name": role.role_name,
        "description": role.description or "",
        "user_count": 0,
    }


@router.get("/permissions")
def get_permissions(db: Session = Depends(get_db)):
    """Returns the database-backed RBAC matrix for all roles and latest navigation modules."""
    roles = _ensure_rbac_seeded(db)
    role_list = [
        {"id": r.id, "role_name": r.role_name, "description": r.description or ""}
        for r in roles
    ]
    matrix: Dict[str, Dict[str, bool]] = {}
    for r in roles:
        matrix[r.role_name] = {p.module_key: bool(p.allowed) for p in r.permissions}

    return {
        "modules": NAV_MODULES,
        "roles": role_list,
        "matrix": matrix,
    }


@router.put("/permissions")
def update_permission(data: Dict[str, Any], db: Session = Depends(get_db)):
    """Persists a role's permission toggle for a navigation module into the database."""
    _ensure_rbac_seeded(db)
    role_name = data.get("role_name")
    module_key = data.get("module_key")
    allowed = data.get("allowed")

    if not role_name or not module_key or allowed is None:
        raise HTTPException(status_code=400, detail="role_name, module_key, and allowed are required")

    role = db.query(Role).filter(Role.role_name == role_name).first()
    if not role:
        raise HTTPException(status_code=404, detail=f"Role '{role_name}' not found")

    perm = (
        db.query(RolePermission)
        .filter(RolePermission.role_id == role.id, RolePermission.module_key == module_key)
        .first()
    )
    if not perm:
        perm = RolePermission(role_id=role.id, module_key=module_key, allowed=bool(allowed))
        db.add(perm)
    else:
        perm.allowed = bool(allowed)

    db.add(AuditLog(
        action="RBAC_PERMISSION_UPDATED",
        entity="RolePermission",
        entity_id=f"{role.role_name}:{module_key}",
        details={"role": role.role_name, "module_key": module_key, "allowed": bool(allowed)},
        actor="admin",
    ))
    db.commit()
    return {"success": True, "role_name": role.role_name, "module_key": module_key, "allowed": bool(allowed)}

