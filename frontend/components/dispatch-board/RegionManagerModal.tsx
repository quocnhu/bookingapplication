"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Button,
  Card,
  Empty,
  Flex,
  Form,
  Input,
  Modal,
  Popconfirm,
  Select,
  Space,
  Spin,
  Tag,
  Typography,
} from "antd";
import { DeleteOutlined, EditOutlined, PlusOutlined } from "@ant-design/icons";
import { api, getErrorMessage } from "@/lib/api";
import { message } from "@/lib/antd-message";

const { Text } = Typography;

export interface RegionRow {
  id: string;
  name: string;
  description?: string | null;
  color?: string | null;
  isActive: boolean;
  sortOrder: number;
  tours: { id: string; code?: string; name: string; type?: string }[];
  _count?: { users: number };
}

interface TourOption {
  id: string;
  code?: string;
  name: string;
  regionId?: string | null;
  region?: { id: string; name: string; color?: string | null } | null;
}

export default function RegionManagerModal({
  open,
  onClose,
  onChanged,
}: {
  open: boolean;
  onClose: () => void;
  onChanged?: () => void;
}) {
  const [regions, setRegions] = useState<RegionRow[]>([]);
  const [tours, setTours] = useState<TourOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<RegionRow | null>(null);
  const [selectedTourIds, setSelectedTourIds] = useState<string[]>([]);
  const [form] = Form.useForm();

  const load = async () => {
    setLoading(true);
    try {
      const [r, t] = await Promise.all([
        api.get("/regions"),
        api.get("/tours", { params: { limit: 500 } }),
      ]);
      setRegions(r.data ?? []);
      setTours(t.data?.items ?? t.data ?? []);
    } catch (e) {
      message.error(getErrorMessage(e, "Could not load regions"));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open) void load();
  }, [open]);

  const tourOptions = useMemo(
    () =>
      tours
        .map((tour) => {
          const otherRegion =
            tour.regionId && tour.regionId !== editing?.id
              ? tour.region
              : null;
          return {
            value: tour.id,
            label: otherRegion
              ? `${tour.name} — in ${otherRegion.name}`
              : tour.name,
          };
        })
        .sort((a, b) => a.label.localeCompare(b.label)),
    [tours, editing?.id],
  );

  const openCreate = () => {
    setEditing(null);
    setSelectedTourIds([]);
    form.setFieldsValue({ name: "", description: "", color: "#13c2c2" });
    setFormOpen(true);
  };

  const openEdit = (region: RegionRow) => {
    setEditing(region);
    setSelectedTourIds(region.tours.map((t) => t.id));
    form.setFieldsValue({
      name: region.name,
      description: region.description ?? "",
      color: region.color ?? "#13c2c2",
    });
    setFormOpen(true);
  };

  const handleToursChange = (ids: string[]) => {
    const conflicts: TourOption[] = [];
    const allowed: string[] = [];
    for (const id of ids) {
      const tour = tours.find((t) => t.id === id);
      if (!tour) continue;
      if (tour.regionId && tour.regionId !== editing?.id) {
        conflicts.push(tour);
      } else {
        allowed.push(id);
      }
    }
    if (conflicts.length > 0) {
      const details = conflicts
        .map(
          (tour) =>
            `"${tour.name}" is already in ${tour.region?.name ?? "another region"}`,
        )
        .join("; ");
      message.warning(
        `${details}. A tour can only belong to one region — remove it from that region first.`,
      );
    }
    setSelectedTourIds(allowed);
  };

  const save = async () => {
    try {
      const values = await form.validateFields();
      setSaving(true);
      const payload = {
        name: values.name,
        description: values.description || undefined,
        color: values.color || undefined,
      };
      if (editing) {
        await api.put(`/regions/${editing.id}`, payload);
        await api.put(`/regions/${editing.id}/tours`, {
          tourIds: selectedTourIds,
        });
        message.success("Region updated");
      } else {
        await api.post("/regions", { ...payload, tourIds: selectedTourIds });
        message.success("Region created");
      }
      setFormOpen(false);
      await load();
      onChanged?.();
    } catch (e: any) {
      if (!e?.errorFields) {
        const text = getErrorMessage(e, "Could not save region");
        if (String(text).toLowerCase().includes("only belong to one region")) {
          message.warning(text);
        } else {
          message.error(text);
        }
      }
    } finally {
      setSaving(false);
    }
  };

  const remove = async (region: RegionRow) => {
    try {
      await api.delete(`/regions/${region.id}`);
      message.success("Region deleted");
      await load();
      onChanged?.();
    } catch (e) {
      message.error(getErrorMessage(e, "Could not delete region"));
    }
  };

  return (
    <>
      <Modal
        open={open}
        onCancel={onClose}
        footer={null}
        width={760}
        title="Regions & tour groups"
        destroyOnClose
      >
        <Flex justify="space-between" align="center" gap={12} wrap style={{ marginBottom: 12 }}>
          <Text type="secondary" style={{ fontSize: 12 }}>
            Create a region/branch and assign tours to it. A tour can belong to
            only one region; region tours appear in that region&apos;s table on
            the Dispatch Board and never in the General board.
          </Text>
          <Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>
            Create region
          </Button>
        </Flex>

        {loading ? (
          <Flex justify="center" style={{ padding: 32 }}>
            <Spin />
          </Flex>
        ) : regions.length === 0 ? (
          <Empty description="No regions yet. Create one and assign tours to it." />
        ) : (
          <Flex vertical gap={10}>
            {regions.map((region) => (
              <Card
                key={region.id}
                size="small"
                style={{ borderRadius: 12 }}
                title={
                  <Space wrap size={8}>
                    <Tag color={region.color || "blue"} style={{ margin: 0 }}>
                      {region.name}
                    </Tag>
                    {region.description ? (
                      <Text type="secondary" style={{ fontSize: 12 }}>
                        {region.description}
                      </Text>
                    ) : null}
                  </Space>
                }
                extra={
                  <Space size={4}>
                    <Text type="secondary" style={{ fontSize: 11 }}>
                      {region._count?.users ?? 0} user(s)
                    </Text>
                    <Button
                      size="small"
                      icon={<EditOutlined />}
                      onClick={() => openEdit(region)}
                    >
                      Edit
                    </Button>
                    <Popconfirm
                      title={`Delete region "${region.name}"?`}
                      description="Its tours will move back to the General board."
                      onConfirm={() => void remove(region)}
                    >
                      <Button
                        size="small"
                        danger
                        icon={<DeleteOutlined />}
                      />
                    </Popconfirm>
                  </Space>
                }
              >
                {region.tours.length === 0 ? (
                  <Text type="secondary" style={{ fontSize: 12 }}>
                    No tours assigned yet.
                  </Text>
                ) : (
                  <Flex wrap gap={6}>
                    {region.tours.map((tour) => (
                      <Tag key={tour.id} style={{ margin: 0 }}>
                        {tour.code ? `${tour.code} · ` : ""}
                        {tour.name}
                      </Tag>
                    ))}
                  </Flex>
                )}
              </Card>
            ))}
          </Flex>
        )}
      </Modal>

      <Modal
        open={formOpen}
        onCancel={() => setFormOpen(false)}
        onOk={() => void save()}
        okText={editing ? "Save region" : "Create region"}
        confirmLoading={saving}
        title={editing ? `Edit region — ${editing.name}` : "Create region"}
        destroyOnClose
      >
        <Form form={form} layout="vertical">
          <Form.Item
            name="name"
            label="Region / branch name"
            rules={[{ required: true, message: "Name is required" }]}
          >
            <Input placeholder="e.g. Central Region" />
          </Form.Item>
          <Form.Item name="description" label="Description">
            <Input placeholder="Optional note shown on the board" />
          </Form.Item>
          <Form.Item name="color" label="Color">
            <Input placeholder="#fa8c16" />
          </Form.Item>
          <Form.Item
            label="Tours in this region"
            extra="A tour can only belong to one region. Tours from other regions must be removed there first."
          >
            <Select
              mode="multiple"
              allowClear
              showSearch
              optionFilterProp="label"
              placeholder="Select tours handled in this region"
              value={selectedTourIds}
              options={tourOptions}
              onChange={handleToursChange}
            />
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
}
