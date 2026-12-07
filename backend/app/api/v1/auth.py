from fastapi import APIRouter, Depends, HTTPException, status, Form
from fastapi.security import OAuth2PasswordBearer, OAuth2PasswordRequestForm
from sqlalchemy.orm import Session
from sqlalchemy import func
from datetime import timedelta
from typing import Dict, Any, List, Optional

from app.core.database import get_db
from app.core.security import verify_password, create_access_token, decode_access_token
from app.core.config import settings
from app.models.company import Company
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

def _get_company_meta(db: Session, company_id: Optional[int]) -> Dict[str, Any]:
    cid = company_id or 1
    comp = db.query(Company).filter(Company.id == cid).first()
    if not comp:
        comp = db.query(Company).first()
    if not comp:
        return {"company_id": cid, "company_code": "DEFAULT", "company_name": "Main Warehouse", "store_code": "FAC-01"}
    return {
        "company_id": comp.id,
        "company_code": comp.company_code,
        "company_name": comp.company_name,
        "store_code": comp.store_code or "FAC-01",
    }


@router.post("/login")
def login(
    form_data: OAuth2PasswordRequestForm = Depends(),
    company_code: Optional[str] = Form(None),
    db: Session = Depends(get_db),
):
    """
    Authenticates user credentials against bcrypt hashes and issues a cryptographically signed JWT.
    Supports optional company_code (or 'COMPANY_CODE:username') for multi-company tenant isolation.
    """
    raw_user = (form_data.username or "").strip()
    resolved_code = (company_code or "").strip().upper()
    if not resolved_code and ":" in raw_user:
        prefix, rest = raw_user.split(":", 1)
        resolved_code = prefix.strip().upper()
        raw_user = rest.strip()

    clean_login = raw_user.lower()
    query = db.query(User).filter(
        (func.lower(User.email) == clean_login) | (func.lower(User.name) == clean_login)
    )

    if resolved_code:
        comp = db.query(Company).filter(func.upper(Company.company_code) == resolved_code, Company.is_active == True).first()
        if not comp:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid company code, username, or password",
                headers={"WWW-Authenticate": "Bearer"}
            )
        query = query.filter(User.company_id == comp.id)

    user = query.first()
    if not user or not verify_password(form_data.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid company code, username, or password" if resolved_code else "Incorrect email or password",
            headers={"WWW-Authenticate": "Bearer"}
        )

    c_meta = _get_company_meta(db, user.company_id)
    role_name = user.role.role_name if user.role else "Warehouse Operator"
    access_token = create_access_token(
        data={
            "sub": user.email,
            "role": role_name,
            "uid": user.id,
            "cid": c_meta["company_id"],
            "company_code": c_meta["company_code"],
            "store_code": c_meta["store_code"],
        }
    )
    return {
        "access_token": access_token,
        "token_type": "bearer",
        "user": {
            "id": user.id,
            "name": user.name,
            "email": user.email,
            "role": role_name,
            "avatar_url": user.avatar_url,
            **c_meta,
        }
    }


@router.post("/register-company")
def register_company(payload: Dict[str, Any], db: Session = Depends(get_db)):
    """
    Onboards a new isolated company/store tenant with its own Administrator account.
    """
    from app.core.security import get_password_hash
    from app.models.location import Warehouse, Zone, Shelf
    from app.models.system_setting import SystemSetting

    company_code = (payload.get("company_code") or "").strip().upper()
    company_name = (payload.get("company_name") or "").strip()
    store_code = (payload.get("store_code") or "FAC-01").strip().upper()
    admin_name = (payload.get("admin_name") or "").strip()
    admin_email = (payload.get("admin_email") or "").strip().lower()
    admin_password = str(payload.get("admin_password") or "")

    if not company_code or not company_name or not admin_name or not admin_email or len(admin_password) < 6:
        raise HTTPException(status_code=400, detail="company_code, company_name, admin_name, admin_email, and password (min 6 chars) are required")

    if db.query(Company).filter(func.upper(Company.company_code) == company_code).first():
        raise HTTPException(status_code=400, detail=f"Company code '{company_code}' already exists")
    if db.query(User).filter(func.lower(User.email) == admin_email).first():
        raise HTTPException(status_code=400, detail="Email is already registered")

    _ensure_rbac_seeded(db)
    admin_role = db.query(Role).filter(func.lower(Role.role_name).contains("admin")).first()
    if not admin_role:
        admin_role = Role(role_name="Administrator", description="Full system access")
        db.add(admin_role)
        db.flush()

    comp = Company(
        company_code=company_code,
        company_name=company_name,
        store_code=store_code,
        is_active=True,
    )
    db.add(comp)
    db.flush()

    wh = Warehouse(name=f"{company_name} Primary Warehouse", code=f"WH-{company_code}", company_id=comp.id)
    db.add(wh)
    db.flush()
    zone = Zone(warehouse_id=wh.id, name="Zone A", code="ZONE-A")
    db.add(zone)
    db.flush()
    db.add(Shelf(zone_id=zone.id, shelf_code=f"{company_code}-SHELF-A", name="Primary Shelf A"))

    db.add(SystemSetting(
        key=f"category.branding.{comp.id}",
        category="branding",
        company_id=comp.id,
        value={
            "company_name": company_name,
            "brand_name": company_name,
            "brand_subtitle": f"{company_code} • {store_code}",
            "facility_code": store_code,
        },
        description=f"Branding for {company_code}",
        last_modified_by=admin_email,
    ))

    user = User(
        name=admin_name,
        email=admin_email,
        password_hash=get_password_hash(admin_password),
        role_id=admin_role.id,
        company_id=comp.id,
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    access_token = create_access_token(
        data={
            "sub": user.email,
            "role": admin_role.role_name,
            "uid": user.id,
            "cid": comp.id,
            "company_code": comp.company_code,
            "store_code": comp.store_code,
        }
    )
    return {
        "access_token": access_token,
        "token_type": "bearer",
        "user": {
            "id": user.id,
            "name": user.name,
            "email": user.email,
            "role": admin_role.role_name,
            "company_id": comp.id,
            "company_code": comp.company_code,
            "company_name": comp.company_name,
            "store_code": comp.store_code,
        },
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
def get_me(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Returns the authenticated user profile and permissions."""
    c_meta = _get_company_meta(db, current_user.company_id)
    return {
        "id": current_user.id,
        "name": current_user.name,
        "email": current_user.email,
        "role": current_user.role.role_name if current_user.role else "Warehouse Operator",
        "created_at": current_user.created_at,
        **c_meta,
    }

NAV_MODULES: List[Dict[str, str]] = [
    {"key": "dashboard", "label": "Dashboard (KPIs & Overview)", "group": "Application Navigation"},
    {"key": "inventory", "label": "Inventory (Products, Tags, WMS Operations, Readers, Antennas)", "group": "Application Navigation"},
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
    return module_key in ("dashboard", "inventory", "monitoring", "exceptions", "history", "help")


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
def get_users(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    """Returns registered users in the caller's company with live database activity counts."""
    _ensure_rbac_seeded(db)
    cid = current_user.company_id or 1
    users = db.query(User).filter((User.company_id == cid) | (User.company_id.is_(None))).order_by(User.id.asc()).all()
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
def create_user(
    data: Dict[str, Any],
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Creates a new warehouse user (Administrator only; can assign any role)."""
    caller_role = (current_user.role.role_name if current_user and current_user.role else "").lower()
    if "admin" not in caller_role:
        raise HTTPException(status_code=403, detail="Only Administrator can create user accounts")

    email = data.get("email")
    if not email:
        raise HTTPException(status_code=400, detail="Email is required")
    existing = db.query(User).filter(User.email == email).first()
    if existing:
        raise HTTPException(status_code=400, detail="User with this email already exists")

    role_name = (data.get("role") or "Warehouse Operator").strip()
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
        role_id=role.id,
        company_id=current_user.company_id or 1,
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
    if "avatar_url" in updates:
        user.avatar_url = str(updates["avatar_url"]).strip() if updates["avatar_url"] else None
    db.add(AuditLog(
        action="USER_UPDATED",
        entity="User",
        entity_id=str(user.id),
        details={"name": user.name, "email": user.email, "password_changed": bool(new_pwd), "avatar_updated": "avatar_url" in updates},
        actor=user.name,
    ))
    db.commit()
    db.refresh(user)
    return {
        "id": user.id,
        "name": user.name,
        "email": user.email,
        "role": user.role.role_name if user.role else "Warehouse Operator",
        "avatar_url": user.avatar_url,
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

