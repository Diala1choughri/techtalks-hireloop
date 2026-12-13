# DEV ONLY: creates a demo company and fake test users.
# Never run this against a real or production database.
# Safe to run repeatedly: existing users get their password and role reset.

from pathlib import Path

from sqlalchemy import text

from backend.app.database import SessionLocal
from backend.app.models.user import User
from backend.app.routers.applications import STORAGE_ROOT, cv_path
from backend.app.security import hash_password

DEMO_PASSWORD = "Test1234!"


def placeholder_pdf(label: str) -> bytes:
    """A minimal one-page PDF that says which demo CV it stands for."""
    stream = f"BT /F1 18 Tf 72 720 Td (Demo CV: {label}) Tj ET".encode()
    objects = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] "
        b"/Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>",
        b"<< /Length %d >>\nstream\n" % len(stream) + stream + b"\nendstream",
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    ]
    out = bytearray(b"%PDF-1.4\n")
    offsets = []
    for i, body in enumerate(objects, start=1):
        offsets.append(len(out))
        out += b"%d 0 obj\n" % i + body + b"\nendobj\n"
    xref = len(out)
    out += b"xref\n0 %d\n0000000000 65535 f \n" % (len(objects) + 1)
    out += b"".join(b"%010d 00000 n \n" % o for o in offsets)
    out += b"trailer\n<< /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n" % (len(objects) + 1, xref)
    return bytes(out)

COMPANY_NAME = "Demo Company"
COMPANY_INDUSTRY = "Technology"

# (email, name, role, password). Fake data only.
USERS = [
    ("hr@test.com", "Test HR", "hr", "Test1234!"),
    ("manager@test.com", "Test Manager", "manager", "Test1234!"),
    ("interviewer@test.com", "Test Interviewer", "interviewer", "Test1234!"),
]


def main():
    db = SessionLocal()
    try:
        # Get or create the demo company
        row = db.execute(
            text("SELECT company_id FROM companies WHERE name = :name"),
            {"name": COMPANY_NAME},
        ).first()
        if row is None:
            row = db.execute(
                text(
                    "INSERT INTO companies (name, industry) "
                    "VALUES (:name, :industry) RETURNING company_id"
                ),
                {"name": COMPANY_NAME, "industry": COMPANY_INDUSTRY},
            ).first()
            print("created company:", COMPANY_NAME)
        company_id = row[0]

        # Create or update each user (the password is hashed here)
        for email, name, role, password in USERS:
            user = (
                db.query(User)
                .filter(User.company_id == company_id, User.email == email)
                .first()
            )
            if user is None:
                db.add(
                    User(
                        company_id=company_id,
                        name=name,
                        email=email,
                        role=role,
                        password_hash=hash_password(password),
                    )
                )
                print("created user:", email, f"({role})")
            else:
                user.name = name
                user.role = role
                user.password_hash = hash_password(password)
                print("updated user:", email, f"({role})")

        db.commit()

        # seed.sql staff (*.example emails) have a placeholder hash: give them
        # the same dev password so the demo companies' data can be used
        demo_staff = (
            db.query(User)
            .filter(User.email.like("%.example"), User.password_hash == "not-a-real-hash")
            .all()
        )
        for user in demo_staff:
            user.password_hash = hash_password(DEMO_PASSWORD)
        db.commit()
        if demo_staff:
            print(f"set dev password for {len(demo_staff)} seed.sql staff accounts")

        # seed.sql applications point to CV files that do not exist: create
        # small placeholder PDFs so "Download CV" works on demo data
        created = 0
        for (stored,) in db.execute(text("SELECT cv_file_path FROM applications")):
            path = cv_path(stored)
            if not path.exists():
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_bytes(placeholder_pdf(Path(stored).stem))
                created += 1
        if created:
            print(f"created {created} placeholder CV files in {STORAGE_ROOT}")
        print("done")
    finally:
        db.close()


if __name__ == "__main__":
    main()