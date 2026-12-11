const photoUploads = [];
function dropUpload(task) {
  const index = photoUploads.indexOf(task);
  if (index >= 0) photoUploads.splice(index, 1);
  URL.revokeObjectURL(task.url);
}
export { photoUploads, dropUpload };
