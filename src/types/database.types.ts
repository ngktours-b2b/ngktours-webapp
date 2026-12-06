export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  __InternalSupabase: {
    PostgrestVersion: "12";
  };
  public: {
    Tables: {
      audit_logs: {
        Row: {
          action: string;
          actor_email: string | null;
          actor_user_id: string | null;
          created_at: string;
          id: string;
          ip_address: string | null;
          metadata: Json;
          resource_id: string | null;
          resource_type: string;
          user_agent: string | null;
        };
        Insert: {
          action: string;
          actor_email?: string | null;
          actor_user_id?: string | null;
          created_at?: string;
          id?: string;
          ip_address?: string | null;
          metadata?: Json;
          resource_id?: string | null;
          resource_type: string;
          user_agent?: string | null;
        };
        Update: {
          action?: string;
          actor_email?: string | null;
          actor_user_id?: string | null;
          created_at?: string;
          id?: string;
          ip_address?: string | null;
          metadata?: Json;
          resource_id?: string | null;
          resource_type?: string;
          user_agent?: string | null;
        };
        Relationships: [];
      };
      cms_branding_settings: {
        Row: {
          brand_domain: string;
          brand_name: string;
          brand_tagline: string;
          copyright_text: string;
          created_at: string;
          favicon_path: string;
          id: number;
          logo_cms_free_height_px: number | null;
          logo_cms_path: string;
          logo_cms_size: string;
          logo_footer_free_height_px: number | null;
          logo_footer_path: string;
          logo_footer_size: string;
          logo_header_free_height_px: number | null;
          logo_header_overlay_free_height_px: number | null;
          logo_header_overlay_path: string;
          logo_header_overlay_size: string;
          logo_header_path: string;
          logo_header_size: string;
          logo_mark_free_height_px: number | null;
          logo_mark_path: string;
          logo_mark_size: string;
          social_facebook_url: string;
          social_instagram_url: string;
          social_linkedin_url: string;
          social_twitter_url: string;
          social_youtube_url: string;
          support_address: string;
          support_email: string;
          support_phone: string;
          updated_at: string;
          updated_by: string | null;
        };
        Insert: {
          brand_domain?: string;
          brand_name?: string;
          brand_tagline?: string;
          copyright_text?: string;
          created_at?: string;
          favicon_path?: string;
          id?: number;
          logo_cms_free_height_px?: number | null;
          logo_cms_path?: string;
          logo_cms_size?: string;
          logo_footer_free_height_px?: number | null;
          logo_footer_path?: string;
          logo_footer_size?: string;
          logo_header_free_height_px?: number | null;
          logo_header_overlay_free_height_px?: number | null;
          logo_header_overlay_path?: string;
          logo_header_overlay_size?: string;
          logo_header_path?: string;
          logo_header_size?: string;
          logo_mark_free_height_px?: number | null;
          logo_mark_path?: string;
          logo_mark_size?: string;
          social_facebook_url?: string;
          social_instagram_url?: string;
          social_linkedin_url?: string;
          social_twitter_url?: string;
          social_youtube_url?: string;
          support_address?: string;
          support_email?: string;
          support_phone?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          brand_domain?: string;
          brand_name?: string;
          brand_tagline?: string;
          copyright_text?: string;
          created_at?: string;
          favicon_path?: string;
          id?: number;
          logo_cms_free_height_px?: number | null;
          logo_cms_path?: string;
          logo_cms_size?: string;
          logo_footer_free_height_px?: number | null;
          logo_footer_path?: string;
          logo_footer_size?: string;
          logo_header_free_height_px?: number | null;
          logo_header_overlay_free_height_px?: number | null;
          logo_header_overlay_path?: string;
          logo_header_overlay_size?: string;
          logo_header_path?: string;
          logo_header_size?: string;
          logo_mark_free_height_px?: number | null;
          logo_mark_path?: string;
          logo_mark_size?: string;
          social_facebook_url?: string;
          social_instagram_url?: string;
          social_linkedin_url?: string;
          social_twitter_url?: string;
          social_youtube_url?: string;
          support_address?: string;
          support_email?: string;
          support_phone?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "cms_branding_settings_updated_by_fkey";
            columns: ["updated_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      cms_destinations: {
        Row: {
          country_code: string;
          created_at: string;
          id: string;
          is_active: boolean;
          name: string;
          slug: string;
          sort_order: number;
          updated_at: string;
        };
        Insert: {
          country_code?: string;
          created_at?: string;
          id?: string;
          is_active?: boolean;
          name: string;
          slug: string;
          sort_order?: number;
          updated_at?: string;
        };
        Update: {
          country_code?: string;
          created_at?: string;
          id?: string;
          is_active?: boolean;
          name?: string;
          slug?: string;
          sort_order?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      cms_media_assets: {
        Row: {
          alt_text: string;
          bucket_name: string;
          category: string;
          content_id: string | null;
          content_slug: string | null;
          content_title: string | null;
          content_type: string | null;
          created_at: string;
          description: string;
          destination_id: string | null;
          destination_slug: string | null;
          file_size: number;
          height: number | null;
          id: string;
          is_primary: boolean;
          media_kind: string;
          media_role: string;
          mime_type: string;
          object_key: string;
          original_filename: string;
          sort_order: number;
          status: string;
          updated_at: string;
          uploaded_by: string | null;
          width: number | null;
        };
        Insert: {
          alt_text?: string;
          bucket_name?: string;
          category: string;
          content_id?: string | null;
          content_slug?: string | null;
          content_title?: string | null;
          content_type?: string | null;
          created_at?: string;
          description?: string;
          destination_id?: string | null;
          destination_slug?: string | null;
          file_size: number;
          height?: number | null;
          id?: string;
          is_primary?: boolean;
          media_kind?: string;
          media_role?: string;
          mime_type: string;
          object_key: string;
          original_filename: string;
          sort_order?: number;
          status?: string;
          updated_at?: string;
          uploaded_by?: string | null;
          width?: number | null;
        };
        Update: {
          alt_text?: string;
          bucket_name?: string;
          category?: string;
          content_id?: string | null;
          content_slug?: string | null;
          content_title?: string | null;
          content_type?: string | null;
          created_at?: string;
          description?: string;
          destination_id?: string | null;
          destination_slug?: string | null;
          file_size?: number;
          height?: number | null;
          id?: string;
          is_primary?: boolean;
          media_kind?: string;
          media_role?: string;
          mime_type?: string;
          object_key?: string;
          original_filename?: string;
          sort_order?: number;
          status?: string;
          updated_at?: string;
          uploaded_by?: string | null;
          width?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "cms_media_assets_destination_id_fkey";
            columns: ["destination_id"];
            isOneToOne: false;
            referencedRelation: "cms_destinations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "cms_media_assets_uploaded_by_fkey";
            columns: ["uploaded_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      cms_media_storage_settings: {
        Row: {
          allowed_mime_types: string[];
          created_at: string;
          id: number;
          last_connection_test_at: string | null;
          last_connection_test_message: string | null;
          last_connection_test_ok: boolean | null;
          last_upload_at: string | null;
          max_upload_bytes: number;
          updated_at: string;
          updated_by: string | null;
        };
        Insert: {
          allowed_mime_types?: string[];
          created_at?: string;
          id?: number;
          last_connection_test_at?: string | null;
          last_connection_test_message?: string | null;
          last_connection_test_ok?: boolean | null;
          last_upload_at?: string | null;
          max_upload_bytes?: number;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          allowed_mime_types?: string[];
          created_at?: string;
          id?: number;
          last_connection_test_at?: string | null;
          last_connection_test_message?: string | null;
          last_connection_test_ok?: boolean | null;
          last_upload_at?: string | null;
          max_upload_bytes?: number;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "cms_media_storage_settings_updated_by_fkey";
            columns: ["updated_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      cms_email_templates: {
        Row: {
          category:
            | "otp_security"
            | "booking_payment"
            | "visa_documents"
            | "trip_concierge"
            | "post_trip"
            | "marketing"
            | "internal_ops";
          created_at: string;
          html_body: string;
          id: string;
          is_active: boolean;
          name: string;
          subject: string;
          template_key: string;
          text_body: string;
          updated_at: string;
          updated_by: string | null;
        };
        Insert: {
          category:
            | "otp_security"
            | "booking_payment"
            | "visa_documents"
            | "trip_concierge"
            | "post_trip"
            | "marketing"
            | "internal_ops";
          created_at?: string;
          html_body: string;
          id?: string;
          is_active?: boolean;
          name: string;
          subject: string;
          template_key: string;
          text_body?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          category?:
            | "otp_security"
            | "booking_payment"
            | "visa_documents"
            | "trip_concierge"
            | "post_trip"
            | "marketing"
            | "internal_ops";
          created_at?: string;
          html_body?: string;
          id?: string;
          is_active?: boolean;
          name?: string;
          subject?: string;
          template_key?: string;
          text_body?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "cms_email_templates_updated_by_fkey";
            columns: ["updated_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      cms_smtp_settings: {
        Row: {
          category_routing: Json;
          created_at: string;
          default_provider: "resend" | "postmark";
          fallback_enabled: boolean;
          id: number;
          postmark_enabled: boolean;
          postmark_from_email: string;
          postmark_from_name: string;
          postmark_last_test_at: string | null;
          postmark_last_test_message: string | null;
          postmark_last_test_ok: boolean | null;
          postmark_message_stream: string;
          postmark_reply_to: string;
          postmark_server_token: string;
          resend_api_key: string;
          resend_enabled: boolean;
          resend_from_email: string;
          resend_from_name: string;
          resend_last_test_at: string | null;
          resend_last_test_message: string | null;
          resend_last_test_ok: boolean | null;
          resend_reply_to: string;
          updated_at: string;
          updated_by: string | null;
        };
        Insert: {
          category_routing?: Json;
          created_at?: string;
          default_provider?: "resend" | "postmark";
          fallback_enabled?: boolean;
          id?: number;
          postmark_enabled?: boolean;
          postmark_from_email?: string;
          postmark_from_name?: string;
          postmark_last_test_at?: string | null;
          postmark_last_test_message?: string | null;
          postmark_last_test_ok?: boolean | null;
          postmark_message_stream?: string;
          postmark_reply_to?: string;
          postmark_server_token?: string;
          resend_api_key?: string;
          resend_enabled?: boolean;
          resend_from_email?: string;
          resend_from_name?: string;
          resend_last_test_at?: string | null;
          resend_last_test_message?: string | null;
          resend_last_test_ok?: boolean | null;
          resend_reply_to?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          category_routing?: Json;
          created_at?: string;
          default_provider?: "resend" | "postmark";
          fallback_enabled?: boolean;
          id?: number;
          postmark_enabled?: boolean;
          postmark_from_email?: string;
          postmark_from_name?: string;
          postmark_last_test_at?: string | null;
          postmark_last_test_message?: string | null;
          postmark_last_test_ok?: boolean | null;
          postmark_message_stream?: string;
          postmark_reply_to?: string;
          postmark_server_token?: string;
          resend_api_key?: string;
          resend_enabled?: boolean;
          resend_from_email?: string;
          resend_from_name?: string;
          resend_last_test_at?: string | null;
          resend_last_test_message?: string | null;
          resend_last_test_ok?: boolean | null;
          resend_reply_to?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "cms_smtp_settings_updated_by_fkey";
            columns: ["updated_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      permissions: {
        Row: {
          code: string;
          created_at: string;
          description: string;
          id: string;
          module: string;
          name: string;
          portal: "cms" | "tms";
        };
        Insert: {
          code: string;
          created_at?: string;
          description?: string;
          id?: string;
          module: string;
          name: string;
          portal?: "cms" | "tms";
        };
        Update: {
          code?: string;
          created_at?: string;
          description?: string;
          id?: string;
          module?: string;
          name?: string;
          portal?: "cms" | "tms";
        };
        Relationships: [];
      };
      profiles: {
        Row: {
          account_type: "staff" | "agent" | "customer";
          avatar_url: string | null;
          company_name: string;
          created_at: string;
          email: string;
          full_name: string;
          id: string;
          last_login_at: string | null;
          mfa_bypass: boolean;
          mfa_enabled: boolean;
          phone_country_code: string;
          phone_number: string;
          status: "invited" | "active" | "suspended" | "deactivated";
          updated_at: string;
        };
        Insert: {
          account_type?: "staff" | "agent" | "customer";
          avatar_url?: string | null;
          company_name?: string;
          created_at?: string;
          email: string;
          full_name?: string;
          id: string;
          last_login_at?: string | null;
          mfa_bypass?: boolean;
          mfa_enabled?: boolean;
          phone_country_code?: string;
          phone_number?: string;
          status?: "invited" | "active" | "suspended" | "deactivated";
          updated_at?: string;
        };
        Update: {
          account_type?: "staff" | "agent" | "customer";
          avatar_url?: string | null;
          company_name?: string;
          created_at?: string;
          email?: string;
          full_name?: string;
          id?: string;
          last_login_at?: string | null;
          mfa_bypass?: boolean;
          mfa_enabled?: boolean;
          phone_country_code?: string;
          phone_number?: string;
          status?: "invited" | "active" | "suspended" | "deactivated";
          updated_at?: string;
        };
        Relationships: [];
      };
      role_permissions: {
        Row: {
          created_at: string;
          granted_by: string | null;
          permission_id: string;
          role_id: string;
        };
        Insert: {
          created_at?: string;
          granted_by?: string | null;
          permission_id: string;
          role_id: string;
        };
        Update: {
          created_at?: string;
          granted_by?: string | null;
          permission_id?: string;
          role_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "role_permissions_granted_by_fkey";
            columns: ["granted_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "role_permissions_permission_id_fkey";
            columns: ["permission_id"];
            isOneToOne: false;
            referencedRelation: "permissions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "role_permissions_role_id_fkey";
            columns: ["role_id"];
            isOneToOne: false;
            referencedRelation: "roles";
            referencedColumns: ["id"];
          },
        ];
      };
      roles: {
        Row: {
          created_at: string;
          description: string;
          id: string;
          is_active: boolean;
          is_system: boolean;
          name: string;
          portal: "cms" | "tms";
          scope: "staff" | "agent" | "system";
          slug: string;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          description?: string;
          id?: string;
          is_active?: boolean;
          is_system?: boolean;
          name: string;
          portal?: "cms" | "tms";
          scope?: "staff" | "agent" | "system";
          slug: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          description?: string;
          id?: string;
          is_active?: boolean;
          is_system?: boolean;
          name?: string;
          portal?: "cms" | "tms";
          scope?: "staff" | "agent" | "system";
          slug?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      user_roles: {
        Row: {
          assigned_at: string;
          assigned_by: string | null;
          role_id: string;
          user_id: string;
        };
        Insert: {
          assigned_at?: string;
          assigned_by?: string | null;
          role_id: string;
          user_id: string;
        };
        Update: {
          assigned_at?: string;
          assigned_by?: string | null;
          role_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "user_roles_assigned_by_fkey";
            columns: ["assigned_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "user_roles_role_id_fkey";
            columns: ["role_id"];
            isOneToOne: false;
            referencedRelation: "roles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "user_roles_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      admin_create_portal_role: {
        Args: {
          p_description: string;
          p_name: string;
          p_permission_ids: string[];
          p_portal: string;
          p_scope: string;
          p_slug: string;
        };
        Returns: string;
      };
      admin_update_cms_branding: {
        Args: {
          p_brand_domain: string;
          p_brand_name: string;
          p_brand_tagline: string;
          p_copyright_text: string;
          p_favicon_path: string;
          p_logo_cms_free_height_px: number | null;
          p_logo_cms_path: string;
          p_logo_cms_size: string;
          p_logo_footer_free_height_px: number | null;
          p_logo_footer_path: string;
          p_logo_footer_size: string;
          p_logo_header_free_height_px: number | null;
          p_logo_header_overlay_free_height_px: number | null;
          p_logo_header_overlay_path: string;
          p_logo_header_overlay_size: string;
          p_logo_header_path: string;
          p_logo_header_size: string;
          p_logo_mark_free_height_px: number | null;
          p_logo_mark_path: string;
          p_logo_mark_size: string;
          p_social_facebook_url: string;
          p_social_instagram_url: string;
          p_social_linkedin_url: string;
          p_social_twitter_url: string;
          p_social_youtube_url: string;
          p_support_address: string;
          p_support_email: string;
          p_support_phone: string;
        };
        Returns: Json;
      };
      admin_update_cms_media_storage_settings: {
        Args: {
          p_allowed_mime_types: string[];
          p_max_upload_bytes: number;
        };
        Returns: Json;
      };
      admin_update_cms_smtp_provider: {
        Args: {
          p_api_key: string | null;
          p_enabled: boolean;
          p_from_email: string;
          p_from_name: string;
          p_message_stream: string;
          p_provider: string;
          p_reply_to: string;
        };
        Returns: Json;
      };
      admin_set_cms_smtp_default_provider: {
        Args: {
          p_apply_to_all?: boolean;
          p_provider: string;
        };
        Returns: Json;
      };
      admin_assign_all_cms_smtp_categories: {
        Args: {
          p_provider: string;
        };
        Returns: Json;
      };
      admin_update_cms_smtp_category_routing: {
        Args: {
          p_fallback_enabled: boolean;
          p_routing: Json;
        };
        Returns: Json;
      };
      admin_upsert_cms_email_template: {
        Args: {
          p_category: string;
          p_html_body: string;
          p_is_active: boolean;
          p_name: string;
          p_subject: string;
          p_template_key: string;
          p_text_body: string;
        };
        Returns: Json;
      };
      admin_reset_cms_email_template: {
        Args: {
          p_category: string;
          p_template_key: string;
        };
        Returns: Json;
      };
      admin_record_cms_media_connection_test: {
        Args: {
          p_message: string;
          p_ok: boolean;
        };
        Returns: Json;
      };
      admin_record_cms_smtp_connection_test: {
        Args: {
          p_message: string;
          p_ok: boolean;
          p_provider: string;
        };
        Returns: Json;
      };
      admin_touch_cms_media_last_upload: {
        Args: Record<PropertyKey, never>;
        Returns: undefined;
      };
      admin_write_cms_media_audit_log: {
        Args: {
          p_action: string;
          p_metadata?: Json;
          p_resource_id: string;
        };
        Returns: undefined;
      };
      admin_get_cms_media_library_stats: {
        Args: Record<PropertyKey, never>;
        Returns: Json;
      };
      admin_list_portal_users: {
        Args: {
          p_page?: number;
          p_page_size?: number;
          p_portal?: string;
          p_search?: string | null;
          p_status?: string;
          p_tms_subfilter?: string;
        };
        Returns: Json;
      };
      admin_delete_portal_user: {
        Args: {
          p_user_id: string;
        };
        Returns: Json;
      };
      admin_provision_portal_user: {
        Args: {
          p_account_type: string;
          p_full_name: string;
          p_role_ids: string[];
          p_status: string;
          p_user_id: string;
        };
        Returns: Json;
      };
      admin_replace_role_permissions: {
        Args: {
          p_permission_ids: string[];
          p_role_id: string;
        };
        Returns: Json;
      };
      admin_update_portal_user: {
        Args: {
          p_full_name: string;
          p_mfa_bypass?: boolean;
          p_mfa_enabled?: boolean;
          p_role_ids: string[];
          p_status: string;
          p_user_id: string;
        };
        Returns: Json;
      };
      bootstrap_first_super_admin: {
        Args: {
          p_email: string;
          p_full_name: string;
          p_user_id: string;
        };
        Returns: Json;
      };
      current_user_has_cms_access: {
        Args: Record<PropertyKey, never>;
        Returns: boolean;
      };
      current_user_can_assign_user_role: {
        Args: {
          p_role_id: string;
          p_target_user_id: string;
        };
        Returns: boolean;
      };
      current_user_can_manage_staff_profile: {
        Args: {
          p_target_user_id: string;
        };
        Returns: boolean;
      };
      current_user_can_revoke_user_role: {
        Args: {
          p_role_id: string;
          p_target_user_id: string;
        };
        Returns: boolean;
      };
      current_user_can_view_staff_user_roles: {
        Args: {
          p_target_user_id: string;
        };
        Returns: boolean;
      };
      current_user_has_permission: {
        Args: {
          p_permission_code: string;
        };
        Returns: boolean;
      };
      current_user_is_active_staff: {
        Args: Record<PropertyKey, never>;
        Returns: boolean;
      };
      current_user_is_super_admin: {
        Args: Record<PropertyKey, never>;
        Returns: boolean;
      };
      get_current_user_permissions: {
        Args: Record<PropertyKey, never>;
        Returns: string[];
      };
      get_cms_auth_context: {
        Args: Record<PropertyKey, never>;
        Returns: Json;
      };
      get_storefront_auth_context: {
        Args: Record<PropertyKey, never>;
        Returns: Json;
      };
      self_register_b2b_agent: {
        Args: {
          p_company_name: string;
          p_full_name: string;
          p_phone_country_code: string;
          p_phone_number: string;
          p_user_id: string;
        };
        Returns: Json;
      };
      recover_super_admin: {
        Args: {
          p_new_email: string;
          p_new_full_name: string;
          p_new_user_id: string;
          p_reason?: string;
          p_revoke_status?: string;
          p_revoke_user_id?: string | null;
        };
        Returns: Json;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

export type PublicTables<T extends keyof Database["public"]["Tables"]> =
  Database["public"]["Tables"][T]["Row"];
