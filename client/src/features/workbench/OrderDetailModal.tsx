import { Modal } from 'antd';
import type { ReactNode } from 'react';
import { useDetailScrollLock } from '../../shared/ui/useDetailScrollLock';

export function OrderDetailModal({open, isMobile, onCancel, footer, children}: {
  open: boolean; isMobile: boolean; onCancel: () => void; footer: ReactNode; children: ReactNode;
}) {
  useDetailScrollLock(open);
  return <Modal
    rootClassName="archive-detail-modal"
    transitionName={isMobile ? "" : undefined}
    open={open}
    title="委托单详情"
    width={isMobile ? "calc(100vw - 16px)" : 1080}
    style={isMobile ? { top: 8, paddingBottom: 8 } : undefined}
    onCancel={onCancel}
    footer={footer}
    styles={{ body: { overflowY: "auto" } }}
  >
    {children}
  </Modal>;
}
