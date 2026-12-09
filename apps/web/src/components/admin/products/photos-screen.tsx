'use client';

/** The real photo step: the shared screen, sending through the server actions. */
import type { ComponentProps } from 'react';
import { uploadPhoto, type UploadServer } from './photos-flow';
import { PhotosStep, type PhotoStepActions } from './photos-step';

export function PhotosScreen({
  request,
  finish,
  cancel,
  reorder,
  remove,
  saveAlt,
  ...step
}: Omit<ComponentProps<typeof PhotosStep>, 'actions'> & UploadServer & Omit<PhotoStepActions, 'upload'>) {
  return (
    <PhotosStep
      {...step}
      actions={{
        upload: (file, target, onStage) => uploadPhoto(file, target, { request, finish, cancel }, onStage),
        reorder,
        remove,
        saveAlt,
      }}
    />
  );
}
