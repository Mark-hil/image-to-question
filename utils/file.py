import os
import time
import uuid
import logging
from typing import List, Optional
from pathlib import Path
from fastapi import UploadFile, status
from config import settings
from utils.exceptions import AppError

logger = logging.getLogger(__name__)

# Allowed file extensions
ALLOWED_IMAGE_EXTENSIONS = {"png", "jpg", "jpeg", "gif"}
ALLOWED_PDF_EXTENSIONS = {"pdf"}
ALLOWED_PPTX_EXTENSIONS = {"pptx", "ppt"}
ALLOWED_DOCX_EXTENSIONS = {"docx", "doc", "txt"}
ALLOWED_EXTENSIONS = ALLOWED_IMAGE_EXTENSIONS.union(ALLOWED_PDF_EXTENSIONS).union(ALLOWED_PPTX_EXTENSIONS).union(ALLOWED_DOCX_EXTENSIONS)

def get_file_extension(filename: str) -> str:
    """Extract and return the file extension in lowercase"""
    return Path(filename).suffix.lower().lstrip('.')

def allowed_file(filename: str) -> bool:
    """Check if the file has an allowed extension"""
    return get_file_extension(filename) in ALLOWED_EXTENSIONS

def is_image(filename: str) -> bool:
    """Check if the file is an image based on its extension"""
    return get_file_extension(filename) in ALLOWED_IMAGE_EXTENSIONS

def is_pdf(filename: str) -> bool:
    """Check if the file is a PDF based on its extension"""
    return get_file_extension(filename) in ALLOWED_PDF_EXTENSIONS

def is_pptx(filename: str) -> bool:
    """Check if the file is a PowerPoint presentation based on its extension"""
    return get_file_extension(filename) in ALLOWED_PPTX_EXTENSIONS

def is_docx(filename: str) -> bool:
    """Check if the file is a Word document or text file based on its extension"""
    return get_file_extension(filename) in ALLOWED_DOCX_EXTENSIONS

def cleanup_file(file_path: Optional[str]) -> bool:
    """
    Safely remove a file from disk if it exists.
    Returns True if removed, False otherwise.
    """
    if not file_path:
        return False
    try:
        if os.path.exists(file_path):
            os.remove(file_path)
            logger.info(f"Cleaned up temporary file: {file_path}")
            return True
    except Exception as e:
        logger.warning(f"Error cleaning up temporary file {file_path}: {e}")
    return False

def cleanup_files(file_paths: Optional[List[str]]) -> None:
    """
    Safely remove multiple files from disk.
    """
    if not file_paths:
        return
    for path in file_paths:
        cleanup_file(path)


def cleanup_expired_uploads(upload_dir: str, max_age_seconds: int = 3600) -> int:
    """
    Remove orphaned temporary files in upload_dir older than max_age_seconds.
    Returns the number of files deleted.
    """
    if not upload_dir or not os.path.isdir(upload_dir):
        return 0

    now = time.time()
    removed = 0
    try:
        with os.scandir(upload_dir) as entries:
            for entry in entries:
                if entry.name.startswith(".") or not entry.is_file(follow_symlinks=False):
                    continue
                try:
                    age = now - entry.stat(follow_symlinks=False).st_mtime
                    if age >= max_age_seconds:
                        os.remove(entry.path)
                        removed += 1
                except FileNotFoundError:
                    continue
                except Exception as e:
                    logger.warning(f"Failed to remove expired upload {entry.path}: {e}")
    except Exception as e:
        logger.warning(f"Error scanning upload directory {upload_dir}: {e}")

    if removed > 0:
        logger.info(f"TTL sweep removed {removed} orphaned file(s) from {upload_dir}")
    return removed

async def save_upload_file(
    upload_file: UploadFile,
    upload_dir: str,
    max_image_size: Optional[int] = None,
    max_pdf_size: Optional[int] = None,
) -> str:
    """
    Save an uploaded file and return its path
    
    Args:
        upload_file: The uploaded file
        upload_dir: Directory to save the file
        max_image_size: Maximum allowed image size in bytes (defaults to settings.MAX_IMAGE_SIZE_MB)
        max_pdf_size: Maximum allowed document/PDF size in bytes (defaults to settings.MAX_DOCUMENT_SIZE_MB)
        
    Returns:
        str: Path to the saved file
        
    Raises:
        HTTPException: If file type is not allowed or size exceeds limits
    """
    if max_image_size is None:
        max_image_size = settings.MAX_IMAGE_SIZE_MB * 1024 * 1024
    if max_pdf_size is None:
        max_pdf_size = settings.MAX_DOCUMENT_SIZE_MB * 1024 * 1024
    if not upload_file.filename:
        raise AppError(
            status_code=status.HTTP_400_BAD_REQUEST,
            error_code="NO_FILE_PROVIDED",
            message="No file provided"
        )
        
    if not allowed_file(upload_file.filename):
        raise AppError(
            status_code=status.HTTP_400_BAD_REQUEST,
            error_code="INVALID_FILE_TYPE",
            message=f"File type not allowed. Allowed types: {', '.join(ALLOWED_EXTENSIONS)}"
        )
        
    # Read file content to check size
    content = await upload_file.read()
    file_size = len(content)
    
    # Check file size based on type
    if is_image(upload_file.filename) and file_size > max_image_size:
        raise AppError(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            error_code="FILE_TOO_LARGE",
            message=f"Image file is too large. Maximum size is {max_image_size // (1024 * 1024)}MB"
        )
    elif (is_pdf(upload_file.filename) or is_pptx(upload_file.filename) or is_docx(upload_file.filename)) and file_size > max_pdf_size:
        raise AppError(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            error_code="FILE_TOO_LARGE",
            message=f"Document file is too large. Maximum size is {max_pdf_size // (1024 * 1024)}MB"
        )
        
    # Reset file pointer after reading
    await upload_file.seek(0)
    
    try:
        # Create a unique, collision-proof filename using UUID
        clean_name = Path(upload_file.filename).name
        unique_name = f"{uuid.uuid4().hex}_{clean_name}"
        file_path = os.path.join(upload_dir, unique_name)
        
        # Ensure target directory exists
        os.makedirs(upload_dir, exist_ok=True)
        
        # Save the file using the content we already read
        with open(file_path, "wb") as buffer:
            buffer.write(content)
            
        return file_path
        
    except Exception as e:
        # Clean up partially written file if it exists
        if 'file_path' in locals() and os.path.exists(file_path):
            try:
                os.remove(file_path)
            except:
                pass
                
        raise AppError(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            error_code="FILE_SAVE_ERROR",
            message=f"Error saving file: {str(e)}"
        )
