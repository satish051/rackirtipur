import React from 'react';
import { Box, Label } from '@adminjs/design-system';
import { useTranslation } from 'adminjs';

// A contact message's email address as a "reply" link.
const EmailLink = ({ property, record, where }) => {
  const { translateProperty } = useTranslation();
  const label = translateProperty(property.label, property.resourceId);
  const email = record?.params?.[property.path];
  if (!email) return where === 'list' ? <span>—</span> : null;

  const href = `mailto:${encodeURIComponent(email).replace(/%40/g, '@')}?subject=${encodeURIComponent('Re: your message to Rotaract Club of Kirtipur')}`;
  const link = (
    <a href={href} onClick={(e) => e.stopPropagation()} style={{ color: '#D91B5C', textDecoration: 'none', fontWeight: 500 }} title="Reply by email">
      {email}
    </a>
  );

  if (where === 'list') return link;
  return (
    <Box mb="xl">
      <Label>{label}</Label>
      <Box style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        {link}
        <a
          href={href}
          className="rk-btn rk-btn-primary"
          style={{ marginTop: 0, padding: '6px 12px', fontSize: 13 }}
        >
          Reply by email
        </a>
      </Box>
    </Box>
  );
};

export default EmailLink;
