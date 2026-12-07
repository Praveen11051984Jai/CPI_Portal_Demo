import mimetypes
import uuid
from pathlib import Path
from typing import Tuple

from fastapi import HTTPException, UploadFile

from app.config import get_settings

settings = get_settings()


async def save_uploaded_file(file: UploadFile, subfolder: str = "documents") -> Tuple[str, bytes]:
    """Save file to private Azure Blob Storage if configured, otherwise fallback to local uploads/."""
    content = await file.read()
    ext = Path(file.filename or "file.bin").suffix.lower() or ".bin"
    safe_name = f"{subfolder}/{uuid.uuid4().hex}{ext}"

    if settings.AZURE_STORAGE_CONNECTION_STRING:
        from azure.storage.blob import BlobServiceClient, ContentSettings

        client = BlobServiceClient.from_connection_string(settings.AZURE_STORAGE_CONNECTION_STRING)
        container = client.get_container_client(settings.AZURE_STORAGE_CONTAINER)
        try:
            container.create_container()
        except Exception:
            pass
        blob = container.get_blob_client(safe_name)
        blob.upload_blob(
            content,
            overwrite=True,
            content_settings=ContentSettings(content_type=file.content_type or "application/octet-stream"),
        )
        return f"/api/files/{safe_name}", content

    target = settings.upload_path / safe_name
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(content)
    return f"/api/files/{safe_name}", content


def read_stored_file(file_path: str) -> Tuple[bytes, str]:
    """Read file bytes and MIME type from private Azure Blob Storage or local uploads/."""
    clean = file_path.lstrip("/")
    if clean.startswith("uploads/"):
        clean = clean[len("uploads/"):]
    if ".." in clean or clean.startswith("/"):
        raise HTTPException(status_code=400, detail="Invalid file path")

    mime, _ = mimetypes.guess_type(clean)
    content_type = mime or "application/octet-stream"

    if settings.AZURE_STORAGE_CONNECTION_STRING:
        from azure.storage.blob import BlobServiceClient

        client = BlobServiceClient.from_connection_string(settings.AZURE_STORAGE_CONNECTION_STRING)
        blob = client.get_container_client(settings.AZURE_STORAGE_CONTAINER).get_blob_client(clean)
        if not blob.exists():
            raise HTTPException(status_code=404, detail="File not found in blob storage")
        data = blob.download_blob().readall()
        return data, content_type

    target = settings.upload_path / clean
    if not target.is_file():
        raise HTTPException(status_code=404, detail="File not found")
    return target.read_bytes(), content_type
