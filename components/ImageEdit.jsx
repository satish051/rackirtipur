import React, { useEffect, useState } from 'react';
import { Box, FormGroup, FormMessage, Input, Label } from '@adminjs/design-system';
import { useTranslation } from 'adminjs';

// Image URL field with a live preview, so editors can see the picture
// before saving. Shows a warning when the link does not load as an image.
const isImageUrl = (v) => typeof v === 'string' && /^(https?:\/\/|\/(?!\/))/i.test(v.trim());

const ImageEdit = ({ property, record, onChange }) => {
  const { translateProperty } = useTranslation();
  const label = translateProperty(property.label, property.resourceId);
  const value = record?.params?.[property.path] ?? '';
  const error = record?.errors?.[property.path];
  const [status, setStatus] = useState('idle'); // idle | loading | ok | broken

  useEffect(() => {
    setStatus(isImageUrl(value) ? 'loading' : 'idle');
  }, [value]);

  return (
    <FormGroup error={Boolean(error)}>
      <Label htmlFor={property.path} required={property.isRequired}>{label}</Label>
      <Input
        id={property.path}
        name={property.path}
        value={value}
        placeholder="https://res.cloudinary.com/…/image.jpg"
        onChange={(e) => onChange(property.path, e.target.value)}
        style={{ width: '100%' }}
      />
      {property.description && (
        <Box mt="sm" style={{ fontSize: 12, color: '#6B7280' }}>{property.description}</Box>
      )}
      {isImageUrl(value) && (
        <Box mt="default" style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
          <img
            src={value}
            alt="Preview"
            onLoad={() => setStatus('ok')}
            onError={() => setStatus('broken')}
            style={{
              display: status === 'broken' ? 'none' : 'block',
              maxWidth: 240, maxHeight: 160, objectFit: 'contain',
              borderRadius: 12, border: '1px solid #EEF0F3', background: '#FAFBFC',
            }}
          />
          {status === 'broken' && (
            <Box style={{ fontSize: 13, color: '#B45309', background: '#FFFBEB', border: '1px solid #FDE68A', borderRadius: 10, padding: '8px 12px' }}>
              This link doesn’t load as an image. Check that it is a direct image URL (it usually ends in .jpg, .png or .webp).
            </Box>
          )}
        </Box>
      )}
      <FormMessage>{error?.message}</FormMessage>
    </FormGroup>
  );
};

export default ImageEdit;
