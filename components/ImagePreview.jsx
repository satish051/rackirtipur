import React, { useState } from 'react';
import { Box, Label } from '@adminjs/design-system';
import { useTranslation } from 'adminjs';

// Shows an image URL field as a picture: a small thumbnail in lists,
// a larger preview on the record's page.
const isImageUrl = (v) => typeof v === 'string' && /^(https?:\/\/|\/(?!\/))/i.test(v.trim());

const Placeholder = ({ size }) => (
  <Box
    style={{
      width: size, height: size, borderRadius: 8, background: '#F3F4F6',
      display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#9CA3AF', fontSize: 11,
    }}
  >
    —
  </Box>
);

const ImagePreview = ({ property, record, where }) => {
  const { translateProperty } = useTranslation();
  const label = translateProperty(property.label, property.resourceId);
  const value = record?.params?.[property.path];
  const [broken, setBroken] = useState(false);

  if (where === 'list') {
    if (!isImageUrl(value) || broken) return <Placeholder size={44} />;
    return (
      <img
        src={value}
        alt=""
        loading="lazy"
        onError={() => setBroken(true)}
        style={{ width: 44, height: 44, objectFit: 'cover', borderRadius: 8, border: '1px solid #EEF0F3', display: 'block' }}
      />
    );
  }

  return (
    <Box mb="xl">
      <Label>{label}</Label>
      {isImageUrl(value) && !broken ? (
        <a href={value} target="_blank" rel="noopener noreferrer" title="Open full size">
          <img
            src={value}
            alt={label}
            onError={() => setBroken(true)}
            style={{ maxWidth: 360, maxHeight: 240, objectFit: 'contain', borderRadius: 12, border: '1px solid #EEF0F3', background: '#FAFBFC', display: 'block' }}
          />
        </a>
      ) : (
        <Box style={{ color: '#6B7280', fontSize: 14 }}>{value ? 'Image could not be loaded.' : 'No image.'}</Box>
      )}
      {value && (
        <Box mt="sm" style={{ fontSize: 12, color: '#9CA3AF', wordBreak: 'break-all' }}>{value}</Box>
      )}
    </Box>
  );
};

export default ImagePreview;
