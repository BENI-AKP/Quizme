console.log('[upload.js] script loaded');

document.addEventListener('DOMContentLoaded', () => {
  const dropZone = document.getElementById('dropZone');
  const fileInput = document.getElementById('fileInput');
  const processBtn = document.getElementById('processBtn');
  const fileNameDisplay = document.getElementById('fileName');
  const fileSizeDisplay = document.getElementById('fileSize');
  const filePreviewContainer = document.getElementById('filePreviewContainer');
  const removeFileBtn = document.getElementById('removeFileBtn');

  console.log('[upload.js] elements found:', {
    dropZone: !!dropZone,
    fileInput: !!fileInput,
    processBtn: !!processBtn,
    filePreviewContainer: !!filePreviewContainer,
  });

  // FIX: the "hidden" CSS class on filePreviewContainer isn't actually
  // hiding it — the preview card (with placeholder text hardcoded into
  // upload.html) was showing on every page load before any file was
  // picked, which is why clicking Process kept silently failing: no real
  // file was ever selected, no matter what the screen appeared to show.
  // Force it hidden here directly via inline style, bypassing the class
  // entirely, so this can't silently fail again regardless of what the
  // CSS does or doesn't define for .hidden.
  if (filePreviewContainer) filePreviewContainer.style.display = 'none';

  // Selected file lives here — set by EITHER the Browse Files input OR a
  // drag-and-drop, so the rest of the code never has to care which one
  // was used. Previously only fileInput.files[0] was checked, but nothing
  // ever wired up dropZone's drag/drop events to populate it, so dropping
  // a file silently did nothing.
  let selectedFile = null;

  function showPreview(file) {
    selectedFile = file;
    if (fileNameDisplay) fileNameDisplay.textContent = file.name;
    if (fileSizeDisplay) fileSizeDisplay.textContent = `${(file.size / (1024 * 1024)).toFixed(2)} MB`;
    if (filePreviewContainer) filePreviewContainer.style.display = 'block';
    console.log('[upload.js] file selected:', file.name, file.size, 'bytes');
  }

  function clearPreview() {
    selectedFile = null;
    if (fileInput) fileInput.value = '';
    if (filePreviewContainer) filePreviewContainer.style.display = 'none';
  }

  // 1. Browse Files (the <input type="file">)
  if (fileInput) {
    fileInput.addEventListener('change', () => {
      if (fileInput.files.length > 0) {
        showPreview(fileInput.files[0]);
      }
    });
  }

  // 2. Drag and drop onto the drop zone — this never existed before.
  if (dropZone) {
    ['dragenter', 'dragover'].forEach((evt) => {
      dropZone.addEventListener(evt, (e) => {
        e.preventDefault();
        e.stopPropagation();
        dropZone.classList.add('dragging');
      });
    });
    ['dragleave', 'dragend'].forEach((evt) => {
      dropZone.addEventListener(evt, (e) => {
        e.preventDefault();
        dropZone.classList.remove('dragging');
      });
    });
    dropZone.addEventListener('drop', (e) => {
      e.preventDefault();
      e.stopPropagation();
      dropZone.classList.remove('dragging');
      const file = e.dataTransfer.files && e.dataTransfer.files[0];
      if (file) showPreview(file);
    });
  }

  // 3. Remove file
  if (removeFileBtn) {
    removeFileBtn.addEventListener('click', (e) => {
      e.preventDefault();
      clearPreview();
    });
  }

  // 4. Process Upload and Auto-Redirect
  async function handleProcessClick(e) {
    if (e) e.preventDefault();
    console.log('[upload.js] Process button clicked. selectedFile =', selectedFile);

    if (!selectedFile) {
      alert('Please select a file first using Browse Files!');
      return;
    }

    const formData = new FormData();
    formData.append('document', selectedFile);

    processBtn.disabled = true;
    processBtn.textContent = 'Uploading & Processing...';

    try {
      const token = localStorage.getItem('token');
      const headers = {};
      if (token) headers['Authorization'] = `Bearer ${token}`;

      console.log('[upload.js] sending request to /api/documents/upload ...');
      const response = await fetch('https://quizme-0vjn.onrender.com://quizme-0vjn.onrender.com/api/documents/upload', {
        method: 'POST',
        headers: headers,
        body: formData
      });

      console.log('[upload.js] response status:', response.status);
      const data = await response.json();
      console.log('[upload.js] response body:', data);

      if (response.ok) {
        const docId = data.documentId || data.document_id || data.id || (data.data && data.data.id);

        if (!docId) {
          alert('Upload succeeded, but no Document ID was returned by the server.');
          return;
        }

        localStorage.setItem('currentDocumentId', docId);
        clearPreview();
        window.location.href = 'generate-quiz.html';
      } else {
        alert(`Upload Failed: ${data.message || 'Server error'}`);
      }
    } catch (error) {
      console.error('[upload.js] fetch threw an error:', error);
      alert('Connection error: Ensure node server.js is running on port 5000.');
    } finally {
      processBtn.disabled = false;
      processBtn.textContent = 'Process Document with AI';
    }
  }

  if (processBtn) {
    // Bound two ways on purpose: addEventListener is the normal path, but
    // .onclick is a completely separate binding mechanism. If something
    // was ever silently preventing addEventListener from working (a stale
    // duplicate element, a listener removed elsewhere, etc.), this is a
    // second independent path to the same handler.
    processBtn.addEventListener('click', handleProcessClick);
    processBtn.onclick = handleProcessClick;

    // Defensive: force this button to always be clickable regardless of
    // any CSS elsewhere that might stack something on top of it or
    // disable pointer events.
    processBtn.style.position = 'relative';
    processBtn.style.zIndex = '999';
    processBtn.style.pointerEvents = 'auto';
  } else {
    console.error('[upload.js] #processBtn was not found in the page at all — check the id in upload.html matches exactly.');
  }
});