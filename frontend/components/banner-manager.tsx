"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Button,
  Empty,
  Flex,
  Image,
  Popconfirm,
  Space,
  Spin,
  Switch,
  Tag,
  Tooltip,
  Typography,
  Upload,
} from "antd";
import {
  ArrowLeftOutlined,
  ArrowRightOutlined,
  DeleteOutlined,
  SyncOutlined,
  UploadOutlined,
} from "@ant-design/icons";
import { api, getErrorMessage } from "@/lib/api";
import { message } from "@/lib/antd-message";

type Banner = {
  id: string;
  imageUrl: string;
  title?: string | null;
  sortOrder: number;
  isActive: boolean;
};

const ACCEPTED = ["image/jpeg", "image/png", "image/webp"];
const MAX_BYTES = 15 * 1024 * 1024;

/** Upload / reorder / hide / delete the homepage slideshow pictures. */
export default function BannerManager() {
  const [banners, setBanners] = useState<Banner[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const { data } = await api.get("/banners/all");
      setBanners(Array.isArray(data) ? data : []);
    } catch (e) {
      message.error(getErrorMessage(e, "Failed to load banners"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Initial load; state is set after the request resolves.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const upload = async (file: File) => {
    setUploading(true);
    try {
      const form = new FormData();
      form.append("file", file);
      await api.post("/banners", form);
      message.success("Banner uploaded");
      await load();
    } catch (e) {
      message.error(getErrorMessage(e, "Failed to upload banner"));
    } finally {
      setUploading(false);
    }
  };

  const beforeUpload = (file: File) => {
    if (!ACCEPTED.includes(file.type)) {
      message.error("Use a JPG, PNG or WEBP image");
      return Upload.LIST_IGNORE;
    }
    if (file.size > MAX_BYTES) {
      message.error("The image must be 15 MB or smaller");
      return Upload.LIST_IGNORE;
    }
    void upload(file);
    return false;
  };

  const syncFolder = async () => {
    setSyncing(true);
    try {
      const { data } = await api.post("/banners/sync-folder");
      const imported = Number(data?.imported ?? 0);
      message.success(
        imported > 0
          ? `Imported ${imported} picture${imported === 1 ? "" : "s"} from the folder`
          : "All pictures in the folder are already listed",
      );
      await load();
    } catch (e) {
      message.error(getErrorMessage(e, "Failed to sync the banners folder"));
    } finally {
      setSyncing(false);
    }
  };

  const toggle = async (banner: Banner, isActive: boolean) => {
    setBusyId(banner.id);
    try {
      await api.put(`/banners/${banner.id}`, { isActive });
      setBanners((prev) =>
        prev.map((item) => (item.id === banner.id ? { ...item, isActive } : item)),
      );
    } catch (e) {
      message.error(getErrorMessage(e, "Failed to update banner"));
    } finally {
      setBusyId(null);
    }
  };

  const remove = async (banner: Banner) => {
    setBusyId(banner.id);
    try {
      await api.delete(`/banners/${banner.id}`);
      setBanners((prev) => prev.filter((item) => item.id !== banner.id));
      message.success("Banner removed");
    } catch (e) {
      message.error(getErrorMessage(e, "Failed to remove banner"));
    } finally {
      setBusyId(null);
    }
  };

  const move = async (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= banners.length) return;
    const next = [...banners];
    [next[index], next[target]] = [next[target], next[index]];
    setBanners(next);
    try {
      await api.put("/banners/reorder", { ids: next.map((b) => b.id) });
    } catch (e) {
      message.error(getErrorMessage(e, "Failed to reorder banners"));
      await load();
    }
  };

  return (
    <Flex vertical gap={14}>
      <Flex justify="space-between" align="center" wrap gap={10}>
        <Typography.Text type="secondary" style={{ fontSize: 13 }}>
          Recommended 1920×1080 (wide pictures). The homepage crossfades every 3
          seconds and shows every active picture. Files copied directly into the
          banners folder can be imported with “Sync folder”.
        </Typography.Text>
        <Space wrap>
          <Button
            icon={<SyncOutlined />}
            loading={syncing}
            onClick={() => void syncFolder()}
          >
            Sync folder
          </Button>
          <Upload
            accept="image/jpeg,image/png,image/webp"
            showUploadList={false}
            beforeUpload={beforeUpload}
          >
            <Button type="primary" icon={<UploadOutlined />} loading={uploading}>
              Upload picture
            </Button>
          </Upload>
        </Space>
      </Flex>

      {loading ? (
        <Flex justify="center" style={{ padding: 24 }}>
          <Spin />
        </Flex>
      ) : banners.length === 0 ? (
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description="No banners yet. Upload the first homepage picture."
        />
      ) : (
        <div className="banner-admin-grid">
          {banners.map((banner, index) => (
            <div key={banner.id} className="banner-admin-item">
              <div className="banner-admin-thumb">
                <Image
                  src={banner.imageUrl}
                  alt={banner.title || `Banner ${index + 1}`}
                  preview={{ mask: "Preview" }}
                  loading="lazy"
                  decoding="async"
                  width="100%"
                  height="100%"
                  style={{ objectFit: "cover" }}
                />
                {!banner.isActive && (
                  <Tag className="banner-admin-hidden" color="default">
                    Hidden
                  </Tag>
                )}
              </div>
              <Flex align="center" justify="space-between" gap={6} style={{ padding: "8px 10px" }}>
                <Flex align="center" gap={6}>
                  <Switch
                    size="small"
                    checked={banner.isActive}
                    loading={busyId === banner.id}
                    onChange={(checked) => void toggle(banner, checked)}
                  />
                  <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                    {banner.isActive ? "Shown" : "Hidden"}
                  </Typography.Text>
                </Flex>
                <Flex align="center" gap={2}>
                  <Tooltip title="Move left">
                    <Button
                      size="small"
                      type="text"
                      icon={<ArrowLeftOutlined />}
                      disabled={index === 0}
                      onClick={() => void move(index, -1)}
                    />
                  </Tooltip>
                  <Tooltip title="Move right">
                    <Button
                      size="small"
                      type="text"
                      icon={<ArrowRightOutlined />}
                      disabled={index === banners.length - 1}
                      onClick={() => void move(index, 1)}
                    />
                  </Tooltip>
                  <Popconfirm
                    title="Remove this picture?"
                    okText="Remove"
                    okButtonProps={{ danger: true }}
                    onConfirm={() => void remove(banner)}
                  >
                    <Button
                      size="small"
                      type="text"
                      danger
                      icon={<DeleteOutlined />}
                      loading={busyId === banner.id}
                    />
                  </Popconfirm>
                </Flex>
              </Flex>
            </div>
          ))}
        </div>
      )}
    </Flex>
  );
}
