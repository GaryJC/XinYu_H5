import { lazy, Suspense } from 'react';
import { Alert, Button, Spin } from 'antd';
import { OrderDetailModal } from '../workbench/OrderDetailModal';
import { WorkOrderPrintButton } from '../work-order-print/WorkOrderPrintButton';
import { WarehouseWorkOrderPhotos } from './WarehouseWorkOrderPhotos';
import { useWarehouseWorkOrder } from './useWarehouseWorkOrder';

const OrderDetail = lazy(() => import('../workbench/OrderDetail').then(m => ({default: m.OrderDetail})));

export function WarehouseWorkOrderModal({orderId, isMobile, onClose}: {
  orderId?: string; isMobile: boolean; onClose: () => void;
}) {
  const {order, error, loading, retry} = useWarehouseWorkOrder(orderId);
  return <OrderDetailModal open={Boolean(orderId)} isMobile={isMobile} onCancel={onClose}
    footer={<div className="archive-detail-actions">
      {order && <WorkOrderPrintButton order={order}/>}
      <Button onClick={onClose}>关闭</Button>
    </div>}>
    {loading && <div role="status"><Spin/> 正在加载委托单…</div>}
    {error && <Alert type="error" showIcon title={error} action={<Button onClick={retry}>重试</Button>}/>}
    {order && <Suspense fallback={<Spin/>}>
      <OrderDetail key={order.id} order={order} isMobile={isMobile}
        readOnlyPhotos={<WarehouseWorkOrderPhotos order={order}/>}/>
    </Suspense>}
  </OrderDetailModal>;
}
